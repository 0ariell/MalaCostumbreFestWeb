-- Arreglo de una falsa alarma (02/12): "La conciliación no corre" avisaba si no había corrida en 20 min con la venta
-- abierta, pero sin compras en 3 días la conciliación corre cada 6 h a propósito (private.recon_tick). Ahora la alarma
-- sigue la misma regla: con movimiento reciente, 20 min; sin movimiento, 7 h.
-- Volver atrás: health_problems como en 20261202220000_respaldo_alarma.sql.

create or replace function private.health_problems() RETURNS TABLE(key text, event_id uuid, title text, body text, url text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
  with fiestas as (
    select e.id, e.status from events e where not e.is_sandbox
  )
  -- 1. Pagadas sin QR (la compra se cobró y no tiene entradas).
  select 'pagadas_sin_qr:' || o.event_id, o.event_id, '⚠️ Compras pagadas sin QR',
         count(*) || ' compra(s) cobradas hace más de 10 minutos no tienen entradas. Revisá Ventas.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pagada' and o.paid_at < now() - interval '10 minutes' and o.paid_at > now() - interval '7 days'
     and not exists (select 1 from tickets t where t.order_id = o.id)
   group by o.event_id
  union all
  -- 2. Reservas vencidas que no se liberaron (la tarea "liberar-reservas" no está corriendo).
  select 'reservas_trabadas:' || o.event_id, o.event_id, '⚠️ Reservas sin liberar',
         count(*) || ' reserva(s) vencidas hace más de 20 minutos siguen reteniendo lugares.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pendiente' and o.reserved_until < now() - interval '20 minutes' and o.reserved_until > now() - interval '3 days'
     and o.transfer_reported_at is null
   group by o.event_id
  union all
  -- 3. Mails trabados (en cola hace más de 30 minutos) o con error en el último día.
  select 'mails:' || m.event_id, m.event_id, '⚠️ Mails sin salir',
         count(*) filter (where m.status in ('pendiente', 'enviando')) || ' en cola hace más de 30 min · ' ||
         count(*) filter (where m.status = 'error') || ' con error. El QR igual está en Mi cuenta.', '/panel/bandeja'
    from mail_outbox m join fiestas f on f.id = m.event_id
   where (m.status in ('pendiente', 'enviando') and m.created_at < now() - interval '30 minutes' and m.created_at > now() - interval '3 days')
      or (m.status = 'error' and m.created_at > now() - interval '1 day')
   group by m.event_id
  union all
  -- 4. Conciliación detenida con la venta abierta (las compras con tarjeta tardan en confirmarse si el webhook falla).
  select 'conciliacion_detenida:' || f.id, f.id, '⚠️ La conciliación no corre',
         'La conciliación con Mercado Pago no está corriendo y la venta está abierta.', '/panel/transacciones'
    from fiestas f
   where f.status = 'en_venta'
     -- Misma lógica que private.recon_tick: con movimiento en 3 días corre cada ~2 min; sin movimiento, cada 6 h.
     and case when exists (select 1 from orders o where o.created_at > now() - interval '3 days')
                or exists (select 1 from bar_sales s where s.at > now() - interval '3 days')
              then not exists (select 1 from recon_runs r where r.started_at > now() - interval '20 minutes')
              else not exists (select 1 from recon_runs r where r.started_at > now() - interval '7 hours') end
  union all
  -- 5. Pagos con error de conciliación en el último día.
  select 'conciliacion_errores:' || i.event_id, i.event_id, '⚠️ Pagos para revisar',
         count(*) || ' pago(s) no se pudieron unir solos a su compra. Revisá Transacciones.', '/panel/transacciones'
    from recon_items i join fiestas f on f.id = i.event_id
   where i.status = 'error' and i.checked_at > now() - interval '1 day'
   group by i.event_id
  union all
  -- 6. Copia del respaldo fuera de la base atrasada (02/12, F2.8): se avisa en cada fecha abierta.
  select 'respaldo_atrasado:' || f.id, f.id, '⚠️ Respaldo sin copiar',
         'La copia diaria del respaldo fuera de la base no anda hace más de 26 horas. Revisá la función respaldo-archivo.', '/panel/developer'
    from fiestas f
   where f.status in ('en_venta', 'pausada', 'agotado')
     and coalesce((select s.last_ok_at from private.backup_state s where s.id = 1) < now() - interval '26 hours', true)
$$;
