-- Reparación autorizada por el dueño: entregar la mesa pagada, sin otro cobro.
-- Operación atómica; aborta ante cualquier cambio inesperado. Sin DDL ni borrados.
begin;
do $repair$
declare
  v_order public.orders;
  v_retry public.orders;
  v_payment public.mp_payments;
  v_result text;
begin
  select * into strict v_order from public.orders where id = 'aa0b224a-6d89-4cb5-98f1-0d42ff95d336' for update;
  select * into strict v_retry from public.orders where id = '0f3b7731-9e21-48d6-a380-41bb15c7c1d2' for update;
  perform 1 from public.batches where id = '26d5ba91-732c-4d69-8a02-82e41583806d' for update;
  select * into strict v_payment from public.mp_payments where id = '188911920243' for update;
  if v_payment.status <> 'approved' or v_payment.refunded <> 0 or v_payment.amount <> 250000
    or v_payment.external_reference <> v_order.id::text or v_payment.event_id <> v_order.event_id
    or v_payment.fetched_at < now() - interval '10 minutes' then
    raise exception 'El pago ya no cumple las condiciones verificadas';
  end if;
  if v_order.status = 'pagada' and v_order.mp_payment_id = v_payment.id then return; end if;
  if v_order.status <> 'expirada' or v_order.mp_payment_id is not null or v_order.total <> 250000
    or v_retry.status <> 'pendiente' or v_retry.mp_payment_id is not null
    or v_retry.buyer_id <> v_order.buyer_id or v_retry.event_id <> v_order.event_id
    or v_retry.total <> v_order.total or v_retry.pay_method <> 'transferencia'
    or exists(select 1 from public.tickets where order_id in (v_order.id,v_retry.id))
    or exists(select 1 from public.payment_attempts where order_id=v_retry.id and status='approved')
    or exists(select 1 from public.mp_payments where external_reference=v_retry.id::text and status='approved') then
    raise exception 'Las compras cambiaron: revisar antes de continuar';
  end if;
  if (select count(*) from public.order_items where order_id in (v_order.id,v_retry.id)
      and batch_id='26d5ba91-732c-4d69-8a02-82e41583806d' and quantity=1) <> 2
    or (select count(*) from public.order_items where order_id in (v_order.id,v_retry.id)) <> 2
    or not exists(select 1 from public.batches where id='26d5ba91-732c-4d69-8a02-82e41583806d' and quota=1 and sold=0 and reserved=1) then
    raise exception 'El inventario cambió';
  end if;
  -- Cierra únicamente el intento duplicado sin pago. No genera aviso de vencimiento.
  update public.orders set status='anulada' where id=v_retry.id;
  update public.batches set reserved=reserved-1 where id='26d5ba91-732c-4d69-8a02-82e41583806d';
  insert into public.audit_log(event_id,actor_id,action,entity,entity_id,detail)
    values(v_order.event_id,null,'orden.duplicada_cerrada','orders',v_retry.id::text,
      jsonb_build_object('motivo','Intento duplicado del mismo comprador; se entrega la compra ya pagada.',
        'compra_pagada',v_order.id,'pago_mp',v_payment.id));
  v_result := public.confirm_mp_payment(v_order.id,v_payment.id,'approved',v_payment.amount,'ARS');
  if v_result <> 'aprobado' then raise exception 'No se confirmó: %',v_result; end if;
  if (select count(*) from public.tickets where order_id=v_order.id and status='valida') <> 10
    or not exists(select 1 from public.batches where id='26d5ba91-732c-4d69-8a02-82e41583806d' and sold=1 and reserved=0)
    or (select count(distinct wallet_id) from public.tickets where order_id=v_order.id) <> 1
    or not exists(select 1 from public.wallets w join public.tickets t on t.wallet_id=w.id
      where t.order_id=v_order.id and w.initial=200000 and w.balance=200000) then
    raise exception 'Falló la verificación de entradas, cupo o consumo';
  end if;
end $repair$;
commit;
