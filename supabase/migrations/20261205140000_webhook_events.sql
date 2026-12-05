-- Avisos de Mercado Pago: se guardan primero y se procesan después (plan de escalado F3.2).
--   · private.webhook_events: cada aviso que llega a mp-webhook (cuerpo, firma, resultado, intentos). Es un registro
--     técnico (decisión 007): la venta y el pago viven en orders / mp_payments, que no se tocan.
--   · Repetido = no hace nada: un aviso con la misma clave (el id de notificación de MP o, si no viene, x-request-id)
--     que ya terminó bien se contesta "ok" sin volver a procesarlo. Si había quedado en error, se reintenta.
--   · Los avisos con firma inválida se guardan (sirven para diagnosticar la clave, F3.1) pero nunca ocupan la clave:
--     un aviso falso no puede bloquear al verdadero.
--   · Retención: 90 días los procesados; 30 días los ignorados, con firma inválida o con error (purge_technical_logs).
-- Volver atrás: publicar mp-webhook del commit anterior; drop function public.webhook_event_begin,
--   public.webhook_event_finish; drop table private.webhook_events; purge_technical_logs como en
--   00000000000000_baseline.sql.

create table private.webhook_events (
  id bigint generated always as identity primary key,
  source text not null default 'mp',
  event_key text,
  topic text,
  action text,
  data_id text,
  body jsonb not null default '{}'::jsonb,
  signature text not null check (signature in ('ok', 'invalida', 'sin_clave')),
  status text not null default 'recibido' check (status in ('recibido', 'procesado', 'ignorado', 'error', 'firma_invalida')),
  result jsonb,
  error text,
  attempts int not null default 1,
  received_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  processed_at timestamptz
);
create unique index webhook_events_key on private.webhook_events (source, event_key) where event_key is not null;
create index webhook_events_received on private.webhook_events (received_at);
create index webhook_events_data on private.webhook_events (data_id) where data_id is not null;
revoke all on private.webhook_events from public, anon, authenticated;

-- Anota el aviso. Devuelve {id, repetido}: repetido = ya se procesó (o se ignoró) antes y no hay que hacer nada.
create function public.webhook_event_begin(p_source text, p_key text, p_topic text, p_action text, p_data_id text,
  p_body jsonb, p_signature text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_status text; v_key text := nullif(left(trim(coalesce(p_key, '')), 200), '');
begin
  if p_signature = 'invalida' then
    insert into private.webhook_events (source, event_key, topic, action, data_id, body, signature, status, error, processed_at)
    values (p_source, null, left(p_topic, 100), left(p_action, 100), left(p_data_id, 100), coalesce(p_body, '{}'::jsonb), 'invalida',
            'firma_invalida', left(p_note, 500), now())
    returning id into v_id;
    return jsonb_build_object('id', v_id, 'repetido', false);
  end if;
  insert into private.webhook_events (source, event_key, topic, action, data_id, body, signature)
  values (p_source, v_key, left(p_topic, 100), left(p_action, 100), left(p_data_id, 100), coalesce(p_body, '{}'::jsonb), p_signature)
  on conflict (source, event_key) where event_key is not null
  do update set attempts = private.webhook_events.attempts + 1, last_seen_at = now()
  returning id, status into v_id, v_status;
  return jsonb_build_object('id', v_id, 'repetido', v_status in ('procesado', 'ignorado'));
end $$;
revoke all on function public.webhook_event_begin(text, text, text, text, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.webhook_event_begin(text, text, text, text, text, jsonb, text, text) to service_role;

-- Cierra el aviso con su resultado: procesado, ignorado (no era de esta venta, aviso de prueba) o error (MP reintenta).
create function public.webhook_event_finish(p_id bigint, p_status text, p_result jsonb default null, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('procesado', 'ignorado', 'error') then raise exception 'Estado inválido: %', p_status using errcode = '22023'; end if;
  update private.webhook_events
     set status = p_status, result = p_result, error = left(p_error, 500), processed_at = now()
   where id = p_id;
end $$;
revoke all on function public.webhook_event_finish(bigint, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.webhook_event_finish(bigint, text, jsonb, text) to service_role;

create or replace function private.purge_technical_logs() returns jsonb
language plpgsql security definer set search_path to 'public', 'private' as $_$
declare v_cron bigint := 0; v_recon bigint := 0; v_hooks bigint := 0;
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
  return jsonb_build_object('cron', v_cron, 'recon_runs', v_recon, 'webhook_events', v_hooks);
end $_$;
