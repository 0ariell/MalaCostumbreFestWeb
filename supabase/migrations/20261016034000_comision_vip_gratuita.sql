-- Una mesa gratuita no puede dividir por cero al calcular la comisión.
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.promoter_board(uuid)'::regprocedure) into v_def;
  execute replace(v_def, 'coalesce(nullif(o.contract_total,0),o.total)', 'greatest(1,coalesce(nullif(o.contract_total,0),o.total))');
end $$;
