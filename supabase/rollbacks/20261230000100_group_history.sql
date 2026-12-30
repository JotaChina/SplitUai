-- Operational rollback. Keep history capture and filtering intact for old clients.
begin;
revoke execute on function public.record_group_refunds(uuid,uuid[],uuid,timestamptz) from authenticated;
commit;
