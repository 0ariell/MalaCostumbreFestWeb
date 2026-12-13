-- F9.4 · Política de datos (decisión 019, decisión C): el texto de los mails recibidos en la casilla se borra al año.
-- Queda la fila (cuándo llegó y a qué casilla) para que el registro no cambie de forma; se borran asunto, cuerpo,
-- copias y la lista de adjuntos (los archivos no se guardan acá: quedan en Resend, con su propio plazo). Corre con la purga diaria que ya existe (private.purge_technical_logs, tarea 'purgar-registros-tecnicos').
--
-- Volver atrás: volver a crear private.purge_technical_logs como está en 20261205140000_webhook_events.sql (sin el
-- bloque de inbound_emails). Lo ya borrado no vuelve.

create or replace function private.purge_technical_logs()
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $function$
declare v_cron bigint := 0; v_recon bigint := 0; v_hooks bigint := 0; v_mails bigint := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute $q$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days'$q$;
    get diagnostics v_cron = row_count;
  end if;
  delete from public.recon_runs
   where started_at < now() - interval '30 days'
     and (ok or started_at < now() - interval '90 days');
  get diagnostics v_recon = row_count;
  delete from private.webhook_events
   where received_at < now() - interval '30 days'
     and (status <> 'procesado' or received_at < now() - interval '90 days');
  get diagnostics v_hooks = row_count;
  -- Mails recibidos de más de un año: se borra el texto (la persona y lo que escribió), queda que llegó un mail.
  update public.inbound_emails
     set subject = '', text_body = '', html_body = null, cc = '{}', attachments = '[]'::jsonb, attachment_count = 0, sender = '[borrado]'
   where received_at < now() - interval '1 year' and sender is distinct from '[borrado]';
  get diagnostics v_mails = row_count;
  return jsonb_build_object('cron', v_cron, 'recon_runs', v_recon, 'webhook_events', v_hooks, 'mails_recibidos', v_mails);
end $function$;
revoke all on function private.purge_technical_logs() from public, anon, authenticated;
