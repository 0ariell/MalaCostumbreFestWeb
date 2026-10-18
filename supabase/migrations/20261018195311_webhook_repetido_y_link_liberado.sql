-- APLICADA en Supabase (versión 20261018195311).
-- 1) Un aviso repetido de Mercado Pago por un pago que ya se procesó no puede "revivir" una compra vencida, anulada o devuelta.
-- 2) Si una compra hecha con link de pública vence sin pago, el link se libera: antes quedaba muerto ("ya tiene una compra").
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.confirm_mp_payment(uuid,text,text,numeric,text)'::regprocedure), chr(13), '');
  a := E'  if p_status = ''approved'' then\n    if v_o.status = ''pagada'' then';
  b := E'  if p_status = ''approved'' then\n    if p_payment_id is not null and v_o.mp_payment_id is not distinct from p_payment_id and v_o.status in (''expirada'', ''anulada'', ''reembolsada'') then return ''repetido''; end if;\n    if v_o.status = ''pagada'' then';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'confirm_mp_payment cambió: no se aplica'; end if;
  execute replace(v, a, b);

  v := replace(pg_get_functiondef('public.confirm_payment(uuid,text,boolean)'::regprocedure), chr(13), '');
  a := E'  if not p_approved then\n    update orders set status = ''expirada'' where id = p_order;';
  b := E'  if not p_approved then\n    update orders set status = ''expirada'' where id = p_order;\n    update sales_links set order_id = null where order_id = p_order;';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'confirm_payment cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
