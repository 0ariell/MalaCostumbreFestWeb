\set ON_ERROR_STOP on
-- Rendimiento (20261228200000): la portada en una consulta dice lo mismo que las tres; la espera no filtra nada; la conciliación escribe
-- solo lo que cambió; las visitas tienen tope y las alarmas nuevas avisan.
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
grant execute on all functions in schema pg_temp to anon;

begin;
-- Una sola fecha vigente y visible.
update events set status = 'finalizado' where id <> :'ev';
update events set status = 'en_venta', is_sandbox = false, starts_at = now() + interval '30 days', ends_at = null,
  settings = settings - 'web_hidden' - 'site_gate_enabled' - 'site_gate_until' where id = :'ev';
select id as tt from ticket_types where event_id = :'ev' order by sort_order limit 1 \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sort_order) values (:'tt', 'Orden 902', 2, 0, 5, 902), (:'tt', 'Orden 901', 1, 0, 5, 901);

-- 1. Portada en una consulta, sin sesión.
set local role anon;
select public_boot() as b \gset
select pg_temp.check((:'b'::jsonb->'home') - 'server_now' = public_home(null) - 'server_now', 'la portada es la misma');
select pg_temp.check(:'b'::jsonb->'home'->'event'->>'id' = :'ev', 'es la fecha vigente');
select pg_temp.check(:'b'::jsonb->'catalog' = ticket_catalog(:'ev'), 'el catálogo es el mismo');
select pg_temp.check(:'b'::jsonb->'published' = web_public(:'ev'), 'lo publicado es lo mismo');
select pg_temp.check((:'b'::jsonb->>'waiting')::boolean is false, 'sin espera');
select pg_temp.check(:'b'::jsonb->>'principal' = principal_event()::text, 'la fecha principal es la misma');
select pg_temp.check(:'b'::jsonb::text !~ 'commission_pct|mp_fee_pct', 'sin comisiones ni ajustes internos');
select pg_temp.check(not (public_boot('no-existe') ? 'catalog'), 'una fecha que no existe no trae catálogo');
reset role;

-- 2. El catálogo trae las tandas de cada tipo, en su orden.
select pg_temp.check((select bool_and(x) from (
  select coalesce(jsonb_agg(b->>'id' order by n) filter (where b is not null), '[]') = coalesce((select jsonb_agg(c->>'id') from jsonb_array_elements(catalog_batches(:'ev')) c where c->>'ticket_type_id' = t->>'id'), '[]') as x
    from jsonb_array_elements(ticket_catalog(:'ev')->0->'ticket_types') t left join lateral jsonb_array_elements(t->'batches') with ordinality y(b, n) on true group by t) z), 'cada tipo con sus tandas en orden');
select pg_temp.check((select count(*) from jsonb_array_elements(ticket_catalog(:'ev')->0->'ticket_types') t, jsonb_array_elements(t->'batches')) = jsonb_array_length(catalog_batches(:'ev')), 'no falta ni sobra ninguna tanda');

-- 3. Pantalla de espera: no se manda nombre, catálogo ni lo publicado, y avisa que hay una espera (aunque la fecha esté oculta).
update events set settings = settings || jsonb_build_object('site_gate_enabled', true, 'site_gate_until', now() + interval '1 day') where id = :'ev';
set local role anon;
select public_boot() as w \gset
select pg_temp.check(not (:'w'::jsonb ? 'catalog') and not (:'w'::jsonb ? 'published') and not (:'w'::jsonb->'home'->'event' ? 'name'), 'en espera no dice nada de la fecha');
select pg_temp.check((:'w'::jsonb->>'waiting')::boolean, 'avisa que hay espera');
reset role;
update events set settings = settings || '{"web_hidden": true}' where id = :'ev';
select pg_temp.check(site_waiting(), 'una fecha oculta en espera también cuenta');
update events set settings = settings || jsonb_build_object('site_gate_until', now() - interval '1 minute') where id = :'ev';
select pg_temp.check(not site_waiting(), 'la espera termina sola');
update events set settings = settings - 'web_hidden' - 'site_gate_enabled' - 'site_gate_until' where id = :'ev';

-- 4. La conciliación escribe solo lo que cambió (xmin cambia en cada escritura; se compara con ctid dentro de la transacción).
\set pago '{"id":"RND-1","status":"approved","amount":100.5,"fee":4,"net":96.5,"payer_name":"Ana","date_created":"2026-12-01T10:00:00-03:00","detail":{"a":1}}'
select pg_temp.check(recon_ingest(:'ev', jsonb_build_array(:'pago'::jsonb)) = 1, 'guarda el pago');
select ctid as c1 from mp_payments where id = 'RND-1' \gset
select pg_temp.check(recon_ingest(:'ev', jsonb_build_array(:'pago'::jsonb)) = 1, 'el mismo pago cuenta como leído');
select pg_temp.check((select ctid from mp_payments where id = 'RND-1') = :'c1'::tid, 'el mismo pago no se reescribe');
select recon_ingest(:'ev', jsonb_build_array(:'pago'::jsonb - 'detail' - 'payer_name'));
select pg_temp.check((select ctid from mp_payments where id = 'RND-1') = :'c1'::tid, 'si faltan datos que ya estaban, no se pierden ni se reescribe');
select recon_ingest(:'ev', jsonb_build_array(:'pago'::jsonb || '{"status":"refunded","refunded":100.5}'));
select pg_temp.check((select status = 'refunded' and refunded = 100.5 and payer_name = 'Ana' from mp_payments where id = 'RND-1'), 'un cambio sí se guarda');

-- 5. Visitas: tope por minuto y por fecha.
delete from page_events where event_id = :'ev';
insert into page_events (event_id, at, visitor, session, kind, path) select :'ev', now(), 'visitante-' || (n % 100), 'sesion-0001', 'vista', '/' from generate_series(1, 4999) n;
select pg_temp.check(track_page_events(:'ev', 'visitante-nuevo', 'sesion-0002', 'celular', '[{"kind":"vista","path":"/"}]') = 1, 'debajo del tope anota');
select pg_temp.check(track_page_events(:'ev', 'visitante-nuevo', 'sesion-0002', 'celular', '[{"kind":"vista","path":"/"}]') = 0, 'pasado el tope no anota');

-- 6. Alarmas del sistema: con todo bien no dicen nada; con las funciones fallando, avisan una vez.
select pg_temp.check(not exists (select 1 from private.infra_problems()), 'sin problemas no avisa');
create schema if not exists net;
create table net._http_response (id bigint, status_code int, timed_out boolean, error_msg text, created timestamptz default now());
insert into net._http_response values (1, 200, false, null, now()), (2, 500, false, null, now()), (3, 502, false, null, now()), (4, null, true, null, now()), (5, null, null, 'corte', now()), (6, 500, false, null, now() - interval '2 hours');
select pg_temp.check(not exists (select 1 from private.infra_problems()), 'cuatro fallas en una hora no alcanzan');
insert into net._http_response values (7, 503, false, null, now());
select pg_temp.check((select count(*) from private.infra_problems() where key = 'funciones_fallando' and event_id = :'ev') = 1, 'cinco fallas avisan');
select private.health_check();
select private.health_check();
select pg_temp.check((select count(*) from push_outbox where event_id = :'ev' and title like '%funciones del servidor%') = 1, 'se avisa una sola vez');
select pg_temp.check(not has_function_privilege('anon', 'private.infra_problems()', 'execute') and not has_function_privilege('authenticated', 'private.infra_problems()', 'execute'), 'nadie de afuera la consulta');

-- La tarea de cada minuto: parada hace 20 minutos avisa; corriendo, no. Y una falla reciente se cuenta leyendo solo lo último.
create schema if not exists cron;
create table cron.job (jobid bigint, jobname text);
create table cron.job_run_details (jobid bigint, runid bigint, status text, start_time timestamptz);
insert into cron.job values (1, 'tick');
insert into cron.job_run_details values (1, 1, 'succeeded', now() - interval '20 minutes');
select pg_temp.check((select count(*) from private.infra_problems() where key = 'tick_parado') = 1, 'avisa si la tarea está parada');
insert into cron.job_run_details values (1, 2, 'failed', now() - interval '1 minute');
select pg_temp.check(not exists (select 1 from private.infra_problems() where key = 'tick_parado'), 'corriendo no avisa');
select pg_temp.check(private.failed_jobs_last_hour() >= 1, 'cuenta la falla reciente');

-- 7. Mails: control sin nada en cola cada 30 minutos.
select pg_temp.check(pg_get_functiondef('private.mail_tick()'::regprocedure) like '%checked_at<now()-interval ''30 minutes''%', 'control de mails cada 30 minutos');
-- 8. Los índices sirven para las consultas de cada minuto.
set local enable_seqscan = off;
do $$ declare v text := ''; r text; begin
  for r in execute $q$explain select id from orders where status='pendiente' and reserved_until<now()$q$ loop v := v || r; end loop;
  if v not like '%orders_por_vencer%' then raise exception 'FALLÓ: las reservas por vencer no usan su índice: %', v; end if;
  v := '';
  for r in execute $q$explain select id from orders where status='pagada' and contract_total>total+balance_paid and balance_due_at<now()$q$ loop v := v || r; end loop;
  if v not like '%orders_senas_por_vencer%' then raise exception 'FALLÓ: las señas por vencer no usan su índice: %', v; end if;
end $$;
rollback;
\echo 'OK: rendimiento'
