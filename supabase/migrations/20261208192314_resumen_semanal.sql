-- Resumen semanal para los dueños (lámina 8, "medir"; plan de escalado F10). Todos los lunes a las 9 de Argentina llega al
-- celular de los dueños un aviso con la semana en números: ventas y plata, alarmas, mails con error y pagos para revisar.
-- Solo lee y encola un aviso (push_outbox); no cambia datos del negocio.
-- Volver atrás: select cron.unschedule('resumen-semanal'); y, para sacarlo del todo,
-- drop function private.send_weekly_summary(); drop function private.weekly_summary(timestamptz);

create or replace function private.weekly_summary(p_now timestamptz default now())
returns table (event_id uuid, title text, body text)
language sql stable security definer set search_path = public, private as $$
  with fiestas as (
    -- Las fechas reales (no de prueba) de las últimas 2 semanas o las que vienen; las más viejas no se listan.
    select e.id, e.name from events e
     where not e.is_sandbox and e.starts_at > p_now - interval '14 days'
       and not private.is_retired(e.id)   -- las fechas borradas (decisión 017) no se resumen
  ), semana as (
    select f.id, f.name,
      (select count(*) from orders o where o.event_id = f.id and o.status = 'pagada' and o.paid_at > p_now - interval '7 days') as ventas,
      (select coalesce(sum(o.total), 0) from orders o where o.event_id = f.id and o.status = 'pagada' and o.paid_at > p_now - interval '7 days') as plata,
      (select count(*) from private.health_alerts a where a.event_id = f.id and a.last_sent > p_now - interval '7 days') as alarmas,
      (select count(*) from mail_outbox m where m.event_id = f.id and m.status = 'error' and m.created_at > p_now - interval '7 days') as mails_error,
      (select count(*) from recon_items i where i.event_id = f.id and i.status = 'error' and i.checked_at > p_now - interval '7 days') as pagos_revisar
    from fiestas f
  )
  select s.id, '📊 Tu semana · ' || s.name,
    s.ventas || ' ventas · $' || replace(to_char(s.plata, 'FM999,999,999'), ',', '.') ||
    ' · alarmas: ' || s.alarmas || ' · mails con error: ' || s.mails_error || ' · pagos para revisar: ' || s.pagos_revisar ||
    case when s.alarmas + s.mails_error + s.pagos_revisar = 0 then ' · todo en orden' else ' · mirá el panel' end
  from semana s
$$;
revoke all on function private.weekly_summary(timestamptz) from public, anon, authenticated;

create or replace function private.send_weekly_summary()
returns integer language plpgsql security definer set search_path = public, private as $$
declare r record; n integer := 0;
begin
  for r in select * from private.weekly_summary() loop
    insert into push_outbox (event_id, title, body, url) values (r.event_id, r.title, r.body, '/panel');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.send_weekly_summary() from public, anon, authenticated;

do $do$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'resumen-semanal';
    -- Lunes 12:00 UTC = 9:00 de Argentina.
    perform cron.schedule('resumen-semanal', '0 12 * * 1', $job$select private.send_weekly_summary()$job$);
  end if;
end $do$;
