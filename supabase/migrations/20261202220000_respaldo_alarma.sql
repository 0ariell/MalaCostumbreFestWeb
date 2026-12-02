-- Plan de escalado F2.8 (ajustes de la revisión independiente):
--  · Alarma nueva en private.health_problems: si la copia del respaldo fuera de la base no anda hace más de 26 h, avisa
--    al celular de los dueños (cada fecha abierta), como las demás alarmas.
--  · private.backup_daily: si el respaldo de una fecha falla, las demás se respaldan igual (y se copia afuera igual).
-- Volver atrás: health_problems sin el bloque 6 (definición en 00000000000000_baseline.sql); backup_daily como en
-- 20261202210000_respaldo_fuera.sql.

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
         'No hubo conciliación con Mercado Pago en los últimos 20 minutos y la venta está abierta.', '/panel/transacciones'
    from fiestas f
   where f.status = 'en_venta'
     and not exists (select 1 from recon_runs r where r.started_at > now() - interval '20 minutes')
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

create or replace function private.backup_daily() returns int
language plpgsql security definer set search_path = public, private as $$
declare n int := 0; e record; v_msg text;
begin
  for e in select id from events where not is_sandbox loop
    begin
      perform private.take_backup(e.id); n := n + 1;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      insert into private.tick_errors(part, error) values ('respaldo', e.id || ': ' || v_msg);
    end;
  end loop;
  perform private.backup_kick();
  return n;
end $$;
revoke all on function private.backup_daily() from public, anon, authenticated;
