-- Mantém os valores anteriores e as permissões da função existente.
set local lock_timeout = '4s';
alter table public.expenses
  drop constraint expenses_category_check,
  add constraint expenses_category_check check (category in ('hospedagem', 'alimentacao', 'transporte', 'corrida', 'atividades', 'outros', 'aluguel', 'luz', 'agua', 'iptu', 'internet', 'viagens', 'streaming', 'fitness', 'fatura_cartao', 'acerto_outros_grupos', 'transporte_gasolina', 'transporte_aluguel_veiculo', 'transporte_onibus', 'transporte_aviao', 'transporte_corrida_app', 'transporte_pedagio', 'transporte_multas', 'transporte_ipva', 'transporte_manutencao', 'gas_cozinha'));
alter table public.direct_charges
  drop constraint direct_charge_category_valid,
  add constraint direct_charge_category_valid check (category in ('alimentacao', 'hospedagem', 'transporte', 'corrida', 'atividades', 'outros', 'aluguel', 'luz', 'agua', 'iptu', 'internet', 'viagens', 'streaming', 'fitness', 'fatura_cartao', 'acerto_outros_grupos', 'transporte_gasolina', 'transporte_aluguel_veiculo', 'transporte_onibus', 'transporte_aviao', 'transporte_corrida_app', 'transporte_pedagio', 'transporte_multas', 'transporte_ipva', 'transporte_manutencao', 'gas_cozinha'));
do $migration$
declare
  original text := pg_get_functiondef('private.save_expense_with_schedule(uuid,uuid,text,text,bigint,uuid,date,text,text,bigint,jsonb,jsonb)'::regprocedure);
  marker constant text := $m$'agua','iptu'$m$;
begin
  if array_length(string_to_array(original, marker), 1) <> 2 or original like '%gas_cozinha%' then
    raise exception 'Revisar validação de categorias da função de despesas';
  end if;
  execute replace(original, marker, $m$'agua','gas_cozinha','iptu'$m$);
end
$migration$;
