begin;
create table public.group_history (
  group_id uuid not null references public.groups(id) on delete restrict,
  kind text not null check (kind in ('expense','refund')),
  source_id uuid not null,
  recorded_by uuid not null,
  recorded_at timestamptz not null default now(),
  snapshot jsonb not null,
  primary key(group_id,kind,source_id)
);
create index group_history_date on public.group_history(group_id, recorded_at desc);
alter table public.group_history enable row level security;
revoke all on public.group_history from public, anon, authenticated;
grant select on public.group_history to authenticated;
create policy history_members on public.group_history for select to authenticated
  using (private.is_current_user_group_member(group_id));

-- Capture before cascading deletes, including deletes from older clients.
create function private.capture_deleted_expense() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_current_user_group_admin(old.group_id) then
    raise exception 'Group administrator required' using errcode='42501';
  end if;
  insert into public.group_history(group_id,kind,source_id,recorded_by,snapshot)
  values(old.group_id,'expense',old.id,auth.uid(),to_jsonb(old) || jsonb_build_object(
    'shares',(select jsonb_agg(s) from public.expense_shares s where s.expense_id=old.id),
    'installments',(select jsonb_agg(i) from public.expense_installments i where i.expense_id=old.id),
    'installment_shares',(select jsonb_agg(p) from public.expense_installment_shares p where p.expense_id=old.id)));
  return old;
end $$;
revoke all on function private.capture_deleted_expense() from public,anon,authenticated;
create trigger capture_deleted_expense before delete on public.expenses
  for each row execute function private.capture_deleted_expense();

-- Original payments remain immutable. Even older clients see only active rows.
create policy exclude_refunds on public.group_settlements as restrictive for select to authenticated
  using (not exists (select from public.group_history h
    where h.group_id=group_settlements.group_id and h.kind='refund' and h.source_id=group_settlements.id));

create function public.record_group_refunds(p_group_id uuid, p_ids uuid[], p_expense_id uuid, p_updated_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.group_settlements%rowtype; n integer := 0;
begin
  if auth.uid() is null or not private.is_current_user_group_admin(p_group_id) then
    raise exception 'Group administrator required' using errcode='42501';
  end if;
  if p_expense_id is not null then
    perform 1 from public.expenses where id=p_expense_id and group_id=p_group_id
      and updated_at=p_updated_at for update;
    if not found then
      if exists(select from public.group_history where group_id=p_group_id and kind='expense'
        and source_id=p_expense_id) and not exists (
          select from unnest(p_ids) x(id) where not exists (
            select from public.group_history h where h.group_id=p_group_id and h.kind='refund' and h.source_id=x.id
          )) then return; end if;
      raise exception 'Expense changed' using errcode='40001';
    end if;
    perform public.delete_expense(p_expense_id);
  end if;
  if p_ids is null or (p_expense_id is null and cardinality(p_ids)=0)
     or cardinality(p_ids)>100 or
     cardinality(p_ids) <> (select count(distinct id) from unnest(p_ids) as x(id)) then
    raise exception 'Invalid selection' using errcode='22023';
  end if;
  for s in select * from public.group_settlements
    where group_id=p_group_id and id=any(p_ids) and status='paid' order by id for update
  loop
    insert into public.group_history(group_id,kind,source_id,recorded_by,snapshot)
      values(p_group_id,'refund',s.id,auth.uid(),to_jsonb(s))
      on conflict (group_id,kind,source_id) do nothing;
    n := n+1;
  end loop;
  if n<>cardinality(p_ids) then raise exception 'Invalid selection' using errcode='22023'; end if;
end $$;
revoke all on function public.record_group_refunds(uuid,uuid[],uuid,timestamptz) from public,anon;
grant execute on function public.record_group_refunds(uuid,uuid[],uuid,timestamptz) to authenticated;
create or replace function private.notify_paid_settlement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_obligation numeric; v_paid numeric; v_remaining numeric; v_kind text; v_key text; v_uid uuid;
begin
  if new.status<>'paid' or (tg_op='UPDATE' and old.status='paid') then return new; end if;
  -- Compare settled total with the still-open net obligation for this payer/recipient pair.
  select greatest(0, coalesce(sum(case when e.paid_by=new.paid_by and s.user_id=new.received_by then s.amount_cents
      when e.paid_by=new.received_by and s.user_id=new.paid_by then -s.amount_cents else 0 end),0))
    into v_obligation from public.expenses e join public.expense_shares s on s.expense_id=e.id where e.group_id=new.group_id;
  select coalesce(sum(amount_cents),0) into v_paid from public.group_settlements gs
    where gs.group_id=new.group_id and gs.status='paid' and gs.paid_by=new.paid_by and gs.received_by=new.received_by and gs.id<>new.id
      and not exists (select from public.group_history h where h.group_id=gs.group_id
        and h.kind='refund' and h.source_id=gs.id);
  v_remaining:=greatest(0,v_obligation-v_paid);
  v_kind:=case when new.amount_cents>=v_remaining then 'settlement_total' else 'settlement_partial' end;
  v_key:='settlement:'||new.id::text||':paid';
  for v_uid in select gm.user_id from public.group_members gm where gm.group_id=new.group_id and gm.active loop
    perform private.add_notification(v_uid,v_key||':'||v_uid::text,v_kind,
      case when v_kind='settlement_total' then 'Acerto concluído' else 'Acerto parcial realizado' end,
      'Um acerto foi registrado em um grupo do SplitUai.','/SplitUai/?group='||new.group_id::text||'&settlement='||new.id::text);
  end loop;
  return new;
end $$;
create or replace function public.import_splitwise_history(
  p_group_id uuid, p_expenses jsonb, p_settlements jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_id uuid;
  v_expenses_added integer := 0;
  v_settlements_added integer := 0;
  v_expense_count integer;
  v_settlement_count integer;
  v_installments jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not private.is_current_user_group_admin(p_group_id) then
    raise exception 'Group administrator required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_expenses) <> 'array' or jsonb_typeof(p_settlements) <> 'array' then
    raise exception 'Import payload must contain expense and settlement arrays' using errcode = '22023';
  end if;
  v_expense_count := jsonb_array_length(p_expenses);
  v_settlement_count := jsonb_array_length(p_settlements);
  if v_expense_count > 2000 or v_settlement_count > 2000 then
    raise exception 'Import is limited to 2000 expenses and 2000 settlements per request' using errcode = '22023';
  end if;

  for v_row in select * from jsonb_to_recordset(p_expenses) as x(
    source_key text, description text, category text, amount_cents bigint,
    paid_by uuid, expense_date date, notes text, shares jsonb
  ) loop
    if v_row.source_key is null or char_length(v_row.source_key) not between 1 and 160 then raise exception 'Invalid expense source key' using errcode = '22023'; end if;
    if exists(select 1 from public.expenses where group_id=p_group_id and splitwise_source_key=v_row.source_key)
      or exists(select from public.group_history h where h.group_id=p_group_id and h.kind='expense'
        and h.snapshot->>'splitwise_source_key'=v_row.source_key) then continue; end if;
    v_installments := jsonb_build_array(jsonb_build_object(
      'installment_number', 1, 'amount_cents', v_row.amount_cents,
      'due_date', v_row.expense_date, 'shares', v_row.shares
    ));
    v_id := private.save_expense_with_schedule(
      null, p_group_id, v_row.description, v_row.category, v_row.amount_cents,
      v_row.paid_by, v_row.expense_date, v_row.notes, 'custom', 0,
      v_row.shares, v_installments
    );
    update public.expenses set splitwise_source_key=v_row.source_key where id=v_id;
    v_expenses_added := v_expenses_added + 1;
  end loop;

  for v_row in select * from jsonb_to_recordset(p_settlements) as x(
    source_key text, paid_by uuid, received_by uuid, amount_cents bigint,
    settlement_date date, description text
  ) loop
    if v_row.source_key is null or char_length(v_row.source_key) not between 1 and 160 then raise exception 'Invalid settlement source key' using errcode = '22023'; end if;
    insert into public.group_settlements(group_id,created_by,paid_by,received_by,amount_cents,settlement_date,description,splitwise_source_key)
    values(p_group_id,(select auth.uid()),v_row.paid_by,v_row.received_by,v_row.amount_cents,v_row.settlement_date,
      coalesce(nullif(btrim(v_row.description),''),'Acerto'),v_row.source_key)
    on conflict (group_id,splitwise_source_key) where splitwise_source_key is not null do nothing;
    if found then v_settlements_added := v_settlements_added + 1; end if;
  end loop;
  return jsonb_build_object('expenses_added',v_expenses_added,'settlements_added',v_settlements_added,
    'expenses_existing',v_expense_count-v_expenses_added,'settlements_existing',v_settlement_count-v_settlements_added);
end $$;
commit;
