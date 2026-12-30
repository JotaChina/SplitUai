-- Disposable Supabase only. Seed three synthetic Auth profiles first. Disable external push.
begin;
do $$
declare
  u uuid[] := array(select id from public.profiles order by id limit 3);
  g uuid := gen_random_uuid(); e uuid := gen_random_uuid(); s uuid := gen_random_uuid();
  pending uuid := gen_random_uuid(); stamp timestamptz;
begin
  if cardinality(u)<3 then raise exception 'Seed 3 profiles first'; end if;
  insert into public.groups(id,name,created_by) values(g,'Teste de histórico',u[1]);
  insert into public.group_members(group_id,user_id) values(g,u[2]);
  insert into public.expenses(id,group_id,created_by,paid_by,description,amount_cents)
    values(e,g,u[1],u[1],'Teste',100) returning updated_at into stamp;
  insert into public.expense_shares(expense_id,group_id,user_id,amount_cents) values(e,g,u[2],100);
  insert into public.group_settlements(id,group_id,created_by,paid_by,received_by,amount_cents,settlement_date,status)
    values(s,g,u[2],u[2],u[1],100,current_date,'paid'),(pending,g,u[2],u[2],u[1],50,current_date,'pending');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',u[2]::text,true);
  begin
    perform public.record_group_refunds(g,array[s],null,null);
    raise exception 'Non-admin allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',u[1]::text,true);
  begin
    perform public.record_group_refunds(g,array[s,pending],e,stamp);
    raise exception 'Pending accepted';
  exception when invalid_parameter_value then null; end;
  if not exists(select from public.expenses where id=e) or exists(select from public.group_history where group_id=g)
    then raise exception 'Partial write'; end if;
  perform public.record_group_refunds(g,array[s],e,stamp);
  perform public.record_group_refunds(g,array[s],e,stamp);
  perform set_config('request.jwt.claim.sub',u[2]::text,true);
  if (select count(*) from public.group_history where group_id=g)<>2
    or exists(select from public.group_settlements where id=s)
    or not exists(select from public.group_settlements where id=pending)
    or not exists(select from public.group_history where source_id=e and jsonb_array_length(snapshot->'shares')=1)
    then raise exception 'Member visibility or snapshot incorrect'; end if;
  perform set_config('request.jwt.claim.sub',u[3]::text,true);
  if exists(select from public.group_history where group_id=g) then raise exception 'Cross-group leak'; end if;
  reset role;
  if not exists(select from public.group_settlements where id=s and status='paid') then raise exception 'Payment lost'; end if;
end $$;
rollback;
