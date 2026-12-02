-- APLICADA en Supabase el 13/10 (versión 20261013174150) con el conector.
-- Devoluciones por Mercado Pago desde el panel (etapa 3.7).
-- Las llama solo la función devolver-pago (service_role) con el usuario ya verificado:
--   1. refund_info: ¿quién pide es dueño? ¿qué pago se devuelve? ¿se puede?
--   2. (la función devuelve la plata en Mercado Pago)
--   3. mark_order_refunded: anula las entradas, libera el cupo y lo anota en el historial.
-- También cubre los pagos que entraron sin entrada (pago tardío sin cupo o monto distinto).

create or replace function public.refund_info(p_order uuid, p_actor uuid, p_payment_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_o orders; v_pay text;
begin
  select * into v_o from orders where id = p_order;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not exists (select 1 from event_roles r where r.event_id = v_o.event_id and r.user_id = p_actor and r.active and r.role = 'owner') then
    raise exception 'Solo un dueño puede devolver pagos.' using errcode = '42501';
  end if;
  if v_o.channel <> 'online' then raise exception 'Las ventas en efectivo no se devuelven por Mercado Pago.' using errcode = '22023'; end if;
  -- Sin p_payment_id: el pago de la compra. Con p_payment_id: tiene que ser el de la compra o uno que entró sin entrada.
  if p_payment_id is null or p_payment_id = v_o.mp_payment_id then
    v_pay := v_o.mp_payment_id;
  end if;
  if v_pay is null then
    select a.detail->>'mp_payment_id' into v_pay from audit_log a
     where a.entity = 'orders' and a.entity_id = p_order::text and a.action in ('pago.sin_cupo', 'pago.monto_distinto')
       and (p_payment_id is null or a.detail->>'mp_payment_id' = p_payment_id)
     order by a.id desc limit 1;
  end if;
  if v_pay is null then raise exception 'Esta compra no tiene un pago para devolver.' using errcode = '22023'; end if;
  if (v_pay = v_o.mp_payment_id and v_o.status = 'reembolsada') or exists (select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action = 'pago.devuelto' and a.detail->>'mp_payment_id' = v_pay) then
    raise exception 'Este pago ya fue devuelto.' using errcode = '22023';
  end if;
  if v_pay = v_o.mp_payment_id and exists (select 1 from tickets where order_id = p_order and status = 'usada') then
    raise exception 'Una de las entradas ya ingresó: no se puede devolver.' using errcode = '22023';
  end if;
  return jsonb_build_object('payment_id', v_pay, 'status', v_o.status, 'total', v_o.total);
end $$;
revoke execute on function public.refund_info(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;
  -- Solo el pago que emitió las entradas las anula; un pago que entró sin entrada solo se anota.
  if v_o.status = 'pagada' and p_payment_id = v_o.mp_payment_id then
    update orders set status = 'reembolsada' where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
  end if;
  -- Si el aviso de MP llegó antes (pago.refunded), la compra ya estaba anulada: solo se anota quién la devolvió.
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, p_actor, 'pago.devuelto', 'orders', p_order::text,
          jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'comprador', v_o.buyer_name));
  return 'devuelto';
end $$;
revoke execute on function public.mark_order_refunded(uuid, uuid, text) from public, anon, authenticated;

-- Pagos que entraron y no tienen entrada (hay que devolverlos). Lo lee el dueño (RLS de audit_log).
create or replace function public.refunds_pending(p_event uuid)
returns table (order_id uuid, payment_id text, motivo text, total int, buyer_name text, at timestamptz)
language sql stable security invoker set search_path = public, extensions as $$
  -- distinct on: MP puede repetir el aviso del mismo pago.
  select distinct on (a.detail->>'mp_payment_id') a.entity_id::uuid, a.detail->>'mp_payment_id', a.action,
         coalesce((a.detail->>'monto')::numeric, (a.detail->>'total')::numeric)::int, o.buyer_name, a.at
    from audit_log a join orders o on o.id = a.entity_id::uuid
   where a.event_id = p_event and a.entity = 'orders' and a.action in ('pago.sin_cupo', 'pago.monto_distinto')
     and (o.status <> 'pagada' or a.detail->>'mp_payment_id' is distinct from o.mp_payment_id)
     and not exists (select 1 from audit_log d where d.entity = 'orders' and d.entity_id = a.entity_id
                       and d.action in ('pago.devuelto', 'pago.refunded') and d.detail->>'mp_payment_id' = a.detail->>'mp_payment_id')
   order by a.detail->>'mp_payment_id', a.at;
$$;
revoke execute on function public.refunds_pending(uuid) from public, anon;
grant execute on function public.refunds_pending(uuid) to authenticated;
