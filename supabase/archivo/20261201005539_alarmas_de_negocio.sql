-- Alarmas de negocio (plan de escalado F1.7). Cada 10 minutos la base revisa si algo se trabó y avisa al celular de los
-- dueños de esa fecha (la misma cola de avisos de las ventas, push_outbox). Cada alarma se repite como mucho cada 6 horas.
-- Revisa: compras pagadas sin QR, reservas vencidas sin liberar, mails trabados o con error, conciliación detenida
-- con la venta abierta, pagos con error de conciliación y tareas programadas que fallan.
-- Solo agrega una tabla privada, funciones y una tarea; no cambia datos del negocio.
-- Volver atrás: select cron.unschedule('alarmas-de-negocio');

create table if not exists private.health_alerts (
  key text primary key,
  event_id uuid,
  last_sent timestamptz not null,
  detail text
);

-- Lo que está mal ahora. Una fila por problema y fecha; sin efectos.
create or replace function private.health_problems()
returns table (key text, event_id uuid, title text, body text, url text)
language sql stable security definer set search_path = public, private as $$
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
$$;
revoke all on function private.health_problems() from public;

-- Tareas programadas que fallan (no son de una fecha: se avisa a los dueños de las fechas abiertas).
create or replace function private.failed_jobs_last_hour()
returns integer language plpgsql stable security definer set search_path = public as $$
declare n integer := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select count(*) from cron.job_run_details where status = 'failed' and start_time > now() - interval '1 hour'$q$ into n;
  end if;
  return n;
end $$;
revoke all on function private.failed_jobs_last_hour() from public;

-- Revisa y avisa. Devuelve lo que encontró (y si avisó).
create or replace function private.health_check()
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare p record; v_out jsonb := '[]'::jsonb; v_sent boolean; v_failed integer;
begin
  for p in
    select * from private.health_problems()
    union all
    select 'tareas_fallando:' || e.id, e.id, '⚠️ Tareas automáticas fallando',
           v_failed_n || ' tarea(s) programadas fallaron en la última hora (mails, reservas, avisos o conciliación).', '/panel/developer'
      from (select private.failed_jobs_last_hour() as v_failed_n) j
      cross join events e
     where j.v_failed_n >= 3 and not e.is_sandbox and e.status = 'en_venta'
  loop
    v_sent := false;
    if not exists (select 1 from health_alerts a where a.key = p.key and a.last_sent > now() - interval '6 hours') then
      insert into push_outbox (event_id, title, body, url) values (p.event_id, p.title, p.body, p.url);
      insert into health_alerts (key, event_id, last_sent, detail) values (p.key, p.event_id, now(), p.body)
        on conflict (key) do update set last_sent = excluded.last_sent, detail = excluded.detail, event_id = excluded.event_id;
      v_sent := true;
    end if;
    v_out := v_out || jsonb_build_object('key', p.key, 'detalle', p.body, 'avisado', v_sent);
  end loop;
  return v_out;
end $$;
revoke all on function private.health_check() from public;

-- Para el panel (más adelante): los problemas de una fecha, solo para sus dueños.
create or replace function public.owner_health(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
begin
  if not exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.role = 'owner' and r.active) then
    raise exception 'Solo un dueño puede ver las alarmas.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', key, 'titulo', title, 'detalle', body, 'url', url))
                     from private.health_problems() where event_id = p_event), '[]'::jsonb);
end $$;
revoke all on function public.owner_health(uuid) from public, anon;
grant execute on function public.owner_health(uuid) to authenticated;

do $do$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'alarmas-de-negocio';
    perform cron.schedule('alarmas-de-negocio', '*/10 * * * *', $job$select private.health_check()$job$);
  end if;
end $do$;
