-- Tareas programadas vigentes en producción (02/12/2026). Las usa la línea base (scripts/baseline.sh).
-- Si una migración nueva cambia una tarea, se actualiza también acá.
do $do$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job
     where jobname in ('alarmas-de-negocio', 'purgar-registros-tecnicos', 'respaldo-diario', 'resumir-analitica', 'tick');
    perform cron.schedule('tick', '* * * * *', $job$select private.tick()$job$);
    perform cron.schedule('alarmas-de-negocio', '*/10 * * * *', $job$select private.health_check()$job$);
    perform cron.schedule('purgar-registros-tecnicos', '17 7 * * *', $job$select private.purge_technical_logs()$job$);
    perform cron.schedule('resumir-analitica', '27 7 * * *', $job$select private.rollup_page_events()$job$);
    perform cron.schedule('respaldo-diario', '0 9 * * *', $job$select private.take_backup(id) from public.events$job$);
  end if;
end $do$;
