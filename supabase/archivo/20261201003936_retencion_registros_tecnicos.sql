-- Retención de registros técnicos (plan de escalado F2.1; decisión 007 del dueño, 30/11/2026).
-- Borra SOLO registros técnicos viejos, nunca datos del negocio:
--   · cron.job_run_details: historial de tareas programadas de más de 7 días (≈ 7.000 filas por día, 42 MB al 30/11).
--   · public.recon_runs: corridas de conciliación de más de 30 días; las fallidas se guardan 90 días.
-- La analítica (page_events) no se toca todavía: antes hace falta el resumen por día (F2.1b).
-- Volver atrás: select cron.unschedule('purgar-registros-tecnicos'); lo purgado no vuelve.

create or replace function private.purge_technical_logs()
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v_cron bigint := 0; v_recon bigint := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute $q$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days'$q$;
    get diagnostics v_cron = row_count;
  end if;
  delete from public.recon_runs
   where started_at < now() - interval '30 days'
     and (ok or started_at < now() - interval '90 days');
  get diagnostics v_recon = row_count;
  return jsonb_build_object('cron', v_cron, 'recon_runs', v_recon);
end $$;

revoke all on function private.purge_technical_logs() from public;

do $do$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'purgar-registros-tecnicos';
    -- Todos los días a las 04:17 de Argentina (07:17 UTC), fuera de horario de fiesta.
    perform cron.schedule('purgar-registros-tecnicos', '17 7 * * *', $job$select private.purge_technical_logs()$job$);
  end if;
end $do$;
