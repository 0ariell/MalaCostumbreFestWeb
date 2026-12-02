-- Plan de escalado F2.2: una sola tarea por minuto ("tick") en vez de cinco. Cada parte ya mira si tiene trabajo antes
-- de hacer algo; esto baja las ejecuciones de fondo de ~7.200 a 1.440 por día sin cambiar qué hace cada una:
--   · liberar reservas vencidas (expire_reservations), cada minuto;
--   · mails y recordatorios (mail_tick, que ya encola los recordatorios), cada minuto;
--   · avisos al celular (push_tick), cada minuto;
--   · conciliación con Mercado Pago (recon_tick), cada ~2 minutos como antes (hoy es lo que confirma las tarjetas).
-- Si una parte falla, las demás siguen: el error queda en private.tick_errors y la alarma "tareas fallando" lo cuenta.
-- Volver atrás:
--   select cron.unschedule('tick');
--   select cron.schedule('liberar-reservas', '* * * * *', 'select public.expire_reservations()');
--   select cron.schedule('enviar-mails', '* * * * *', 'select private.mail_tick()');
--   select cron.schedule('enviar-avisos', '* * * * *', 'select private.push_tick()');
--   select cron.schedule('recordatorios-evento', '* * * * *', 'select private.enqueue_due_event_reminders()');
--   select cron.schedule('conciliar-mp', '*/2 * * * *', 'select private.recon_tick()');
--   y failed_jobs_last_hour como en 20261201005539_alarmas_de_negocio.sql; drop function private.tick(); drop table private.tick_errors;

create table if not exists private.tick_errors (
  id    bigint generated always as identity primary key,
  at    timestamptz not null default now(),
  part  text not null,
  error text not null
);
revoke all on private.tick_errors from public, anon, authenticated;

create or replace function private.tick()
returns jsonb language plpgsql security definer set search_path = public, private, extensions, pg_temp
  -- Sin límite de tiempo: un corte por tiempo no se puede atajar y frenaría todas las partes juntas.
  set statement_timeout = 0 as $$
declare v_fails jsonb := '[]'::jsonb; v_msg text;
begin
  begin perform private.mail_tick();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('mails', v_msg); v_fails := v_fails || to_jsonb('mails'::text); end;
  begin perform private.push_tick();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('avisos', v_msg); v_fails := v_fails || to_jsonb('avisos'::text); end;
  -- Conciliación cada ~2 minutos según su última corrida real (no según el minuto del reloj, que podía saltear una vuelta).
  if coalesce((select last_kick_at from private.recon_state where id = 1) < now() - interval '90 seconds', true) then
    begin perform private.recon_tick();
    exception when others then get stacked diagnostics v_msg = message_text;
      insert into private.tick_errors(part, error) values ('conciliacion', v_msg); v_fails := v_fails || to_jsonb('conciliacion'::text); end;
  end if;
  -- Reservas al final: así las filas que traba quedan trabadas el menor tiempo posible.
  begin perform public.expire_reservations();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('reservas', v_msg); v_fails := v_fails || to_jsonb('reservas'::text); end;
  -- Registro técnico: se guarda una semana.
  if extract(minute from now())::int = 0 then delete from private.tick_errors where at < now() - interval '7 days'; end if;
  return jsonb_build_object('fallas', v_fails);
end $$;
revoke all on function private.tick() from public, anon, authenticated;

-- La alarma "tareas fallando" cuenta también las partes del tick que fallaron.
create or replace function private.failed_jobs_last_hour()
returns integer language plpgsql stable security definer set search_path = public as $$
declare n integer := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select count(*) from cron.job_run_details where status = 'failed' and start_time > now() - interval '1 hour'$q$ into n;
  end if;
  return n + (select count(*)::integer from private.tick_errors where at > now() - interval '1 hour');
end $$;

do $do$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job
     where jobname in ('liberar-reservas', 'enviar-mails', 'enviar-avisos', 'recordatorios-evento', 'conciliar-mp', 'tick');
    perform cron.schedule('tick', '* * * * *', $job$select private.tick()$job$);
  end if;
end $do$;
