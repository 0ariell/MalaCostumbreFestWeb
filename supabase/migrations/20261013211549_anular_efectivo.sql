-- APLICADA en Supabase el 13/10/2026 (versión 20261013211549) · anular una venta en efectivo cargada por error.
-- Anular una venta en efectivo cargada por error (solo dueños).
-- Anula las entradas (si ninguna ingresó), libera el cupo y descuenta el monto de la caja de la pública
-- con un ajuste negativo (no se borra nada: queda todo en la caja y en el historial).
create or replace function public.cash_void(p_order uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_parent uuid;
begin
  select * into v_o from orders where id = p_order for update;
  if not found or v_o.channel <> 'efectivo' then raise exception 'Esa venta en efectivo no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_o.status <> 'pagada' then raise exception 'La venta ya estaba anulada.' using errcode = '22023'; end if;
  if exists (select 1 from tickets where order_id = p_order and status = 'usada') then raise exception 'Una de las entradas ya ingresó: no se puede anular.' using errcode = '22023'; end if;
  update orders set status = 'anulada' where id = p_order;
  update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
  update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
  for v_i in select * from order_items where order_id = p_order loop
    update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
  end loop;
  select parent_id into v_parent from event_roles where user_id = v_o.created_by and event_id = v_o.event_id and role = 'rrpp';
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, order_id, by)
  values (v_o.event_id, 'ajuste', -v_o.total, v_o.created_by, coalesce(v_parent, v_o.created_by), p_order, auth.uid());
  perform private.audit(v_o.event_id, 'venta.anular', 'order', p_order::text, jsonb_build_object('monto', v_o.total, 'comprador', v_o.buyer_name));
end $$;
revoke execute on function public.cash_void(uuid) from public, anon;
grant execute on function public.cash_void(uuid) to authenticated;
