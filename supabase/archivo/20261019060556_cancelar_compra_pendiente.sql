-- APLICADA en Supabase (versión 20261019060556).
-- Quien vuelve de Mercado Pago sin pagar podía quedar trabado: su compra pendiente sigue reservando lugar, gasta el cupón y
-- cuenta para el máximo de compras sin terminar. Ahora puede cancelarla él mismo (libera lugar y cupón) y empezar de nuevo.
-- Si después igual pagara en Mercado Pago, el pago tardío se maneja como siempre (reactiva si hay lugar, si no se devuelve).
create or replace function public.cancel_pending_order(p_order uuid)
returns void language plpgsql security definer set search_path = public, extensions as $f$
declare v_o orders;
begin
  if auth.uid() is null then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_o from orders where id = p_order and buyer_id = auth.uid() for update;
  if not found then raise exception 'No encontramos esa compra.' using errcode = '22023'; end if;
  if v_o.status <> 'pendiente' then raise exception 'Esa compra ya no está pendiente.' using errcode = '22023'; end if;
  if v_o.pay_method = 'transferencia' and v_o.transfer_reported_at is not null then
    raise exception 'Ya avisaste la transferencia: esperá a que el equipo la revise.' using errcode = '22023';
  end if;
  perform confirm_payment(v_o.id, null, false);
end $f$;
revoke all on function public.cancel_pending_order(uuid) from public, anon;
grant execute on function public.cancel_pending_order(uuid) to authenticated;
