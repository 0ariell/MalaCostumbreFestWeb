-- APLICADA en Supabase (versión 20261018192631).
-- Cupón: una compra pendiente cuenta como uso mientras la reserva esté vigente (así dos personas no
-- pueden quedarse con el último cupón) y el pago nunca falla por el cupón: confirm_payment no puede
-- pasarse de max_uses. Antes la segunda compra se cobraba en Mercado Pago y no recibía entrada.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure), chr(13), '');
  a := 'and active and uses < max_uses for update;';
  b := 'and active and uses + (select count(*) from orders oc where oc.event_id = p_event and oc.status = ''pendiente'' and oc.reserved_until > now() and lower(oc.coupon_code) = lower(coupons.code)) < max_uses for update;';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'create_order_for cambió: no se aplica'; end if;
  execute replace(v, a, b);

  v := replace(pg_get_functiondef('public.confirm_payment(uuid,text,boolean)'::regprocedure), chr(13), '');
  a := 'update coupons set uses = uses + 1 where event_id';
  b := 'update coupons set uses = least(uses + 1, max_uses) where event_id';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'confirm_payment cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
