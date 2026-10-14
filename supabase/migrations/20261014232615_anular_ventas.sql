-- APLICADA en Supabase el 14/10 (versión 20261014232615) con el conector.
-- Anular ventas desde el panel (dueños): las de prueba, las que se cancelan con o sin devolución.
--   Pendiente → se cancela y libera el lugar reservado.
--   Pagada    → las entradas dejan de valer, se libera el cupo y se borra el saldo de barra.
--               'reembolsada' si ya se devolvió la plata (a mano o por transferencia); si no, 'anulada'.
-- La devolución por Mercado Pago sigue yendo por la función devolver-pago (mueve plata de verdad).
-- No se borra nada: la compra queda en el historial con su estado y quién la anuló.

set local lock_timeout = '15s';

create or replace function public.void_order(p_order uuid, p_refunded boolean default false, p_note text default null) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_new order_status;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede anular compras.' using errcode = '42501'; end if;

  if v_o.status = 'pendiente' then
    perform confirm_payment(p_order, null, false);       -- libera la reserva igual que cuando vence
    update orders set status = 'anulada' where id = p_order;
    v_new := 'anulada';
  elsif v_o.status = 'pagada' then
    if exists (select 1 from tickets where order_id = p_order and status = 'usada') then
      raise exception 'Alguien ya entró con esta compra: no se puede anular.' using errcode = '22023';
    end if;
    v_new := case when p_refunded then 'reembolsada'::order_status else 'anulada'::order_status end;
    update orders set status = v_new where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
  else
    raise exception 'Esta compra ya está %.', v_o.status using errcode = '22023';
  end if;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'venta.anulada', 'orders', p_order::text,
          jsonb_build_object('estado', v_new, 'antes', v_o.status, 'devuelta', p_refunded, 'nota', nullif(btrim(coalesce(p_note, '')), ''),
                             'total', v_o.total, 'comprador', v_o.buyer_name));
  return v_new::text;
end $$;
revoke all on function public.void_order(uuid, boolean, text) from public, anon;
grant execute on function public.void_order(uuid, boolean, text) to authenticated;
