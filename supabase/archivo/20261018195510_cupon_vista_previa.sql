-- APLICADA en Supabase (versión 20261018195510).
-- Vista previa del cupón en el checkout: cuánto descuenta y si todavía se puede usar, antes de pagar.
-- Usa la misma cuenta que create_order_for (las compras pendientes vigentes cuentan como uso).
create or replace function public.coupon_preview(p_event uuid, p_code text, p_subtotal integer)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare c coupons;
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión.' using errcode = '28000'; end if;
  select * into c from coupons where event_id = p_event and lower(code) = lower(btrim(coalesce(p_code, ''))) and active
     and uses + (select count(*) from orders oc where oc.event_id = p_event and oc.status = 'pendiente' and oc.reserved_until > now() and lower(oc.coupon_code) = lower(coupons.code)) < max_uses;
  if not found then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'code', c.code,
    'discount', case when c.kind = 'porcentaje' then (greatest(p_subtotal, 0) * least(c.value, 100)) / 100 else least(c.value, greatest(p_subtotal, 0)) end);
end $$;
revoke all on function public.coupon_preview(uuid, text, integer) from public, anon;
grant execute on function public.coupon_preview(uuid, text, integer) to authenticated;
