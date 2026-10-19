-- APLICADA en Supabase (versión 20261019063509).
-- Una seña que venció (la persona no completó el saldo) queda como "no reintegrada" a propósito, pero aparecía en "Pagos para devolver"
-- y en "Pago para revisar" como si fuera un cobro sin entrada, y se podía devolver con un clic. Ahora esas señas no figuran;
-- un pago aprobado sobre una compra vencida que NO fue una seña vencida sigue apareciendo igual.
do $d$
declare v text; a text; b text;
  extra text := 'not (o.status = ''expirada'' and o.mp_payment_id is not distinct from p.provider_payment_id and exists (select 1 from audit_log sv where sv.entity = ''orders'' and sv.entity_id = p.order_id::text and sv.action = ''seña.vencida''))';
begin
  v := replace(pg_get_functiondef('public.refunds_pending(uuid)'::regprocedure), chr(13), '');
  a := '(o.mp_payment_id is distinct from p.provider_payment_id or o.status not in (''pagada'', ''reembolsada''))';
  b := '(' || a || ' and ' || extra || ')';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'refunds_pending cambió: no se aplica'; end if;
  execute replace(v, a, b);

  v := pg_get_functiondef('public.owner_operations(uuid)'::regprocedure);
  a := '(round(p.amount) <> o.total or o.mp_payment_id is distinct from p.provider_payment_id or o.status not in (''pagada'',''reembolsada''))';
  b := '(' || a || ' and ' || extra || ')';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'owner_operations cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
