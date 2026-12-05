\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Conciliación como red del webhook: latido, historial solo con novedades y alarma de webhook perdido (05/12, F3.4)'

begin;
update events set status = 'en_venta', starts_at = now() + interval '20 days', ends_at = now() + interval '20 days 6 hours' where id = :'ev';
delete from recon_runs; delete from private.recon_heartbeat;
-- Una corrida sin novedades: late, pero no deja fila en el historial.
select recon_finish(:'ev', 'auto', true, 0, now() - interval '3 days');
select recon_finish(:'ev', 'auto', true, 0, now() - interval '3 days');
select pg_temp.check((select ok and last_ok_at is not null and last_run_at > now() - interval '1 minute' from private.recon_heartbeat where event_id = :'ev'), 'late en cada corrida');
select pg_temp.check(not exists (select 1 from recon_runs where event_id = :'ev' and recovered = 0 and ok and errors = 0 and matched = 0), 'sin novedades: no se registra');
-- Falla: se registra y el latido guarda la última buena.
select recon_finish(:'ev', 'auto', false, 0, now() - interval '3 days', 'Mercado Pago no respondió');
select pg_temp.check((select not ok and last_ok_at is not null and message like 'Mercado Pago%' from private.recon_heartbeat where event_id = :'ev'), 'falla: latido con la última buena');
select pg_temp.check(exists (select 1 from recon_runs where event_id = :'ev' and not ok), 'falla: se registra');
-- A mano: se registra siempre.
select recon_finish(:'ev', 'manual', true, 0, now() - interval '3 days');
select pg_temp.check(exists (select 1 from recon_runs where event_id = :'ev' and source = 'manual'), 'a mano: se registra');
-- La pantalla lee el latido.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select public.recon_status(:'ev') as st \gset
reset role;
select pg_temp.check((:'st'::jsonb->'ultima'->>'fuente') = 'manual' and :'st'::jsonb->>'ultima_ok' is not null, 'recon_status con el latido');
-- Recuperó un pago que el webhook no trajo: se registra y avisa.
select pg_temp.check(not exists (select 1 from private.health_problems() where key like 'webhook_perdido:%'), 'sin recuperados no avisa');
select recon_finish(:'ev', 'auto', true, 3, now() - interval '3 days', null, 2);
select pg_temp.check((select recovered = 2 from recon_runs where event_id = :'ev' order by id desc limit 1), 'recuperados: se registran');
select pg_temp.check(exists (select 1 from private.health_problems() where key = 'webhook_perdido:' || :'ev' and body like '2 pago(s)%'), 'recuperados: alarma de webhook');
update recon_runs set started_at = now() - interval '2 hours' where recovered > 0;
select pg_temp.check(not exists (select 1 from private.health_problems() where key like 'webhook_perdido:%'), 'la alarma mira la última hora');
-- Webhook fallando: hubo un recuperado en las últimas 24 h (o firmas inválidas).
select pg_temp.check(private.webhook_failing(), 'recuperó hace 2 h: el webhook falla');
delete from recon_runs where recovered > 0; delete from private.webhook_events;
select pg_temp.check(not private.webhook_failing(), 'sin señales: el webhook anda');
insert into private.webhook_events (signature, status, received_at) values ('invalida', 'firma_invalida', now() - interval '3 hours');
select pg_temp.check(private.webhook_failing(), 'firma inválida reciente: falla');
-- Con movimiento y webhook fallando, 25 min sin conciliar ya avisa (corre cada 2 min); con el webhook bien, no.
insert into orders (event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, buyer_id, created_by, channel, created_at)
  values (:'ev', 'anulada', 1000, 1000, 'Mov', '30000011', 'mov@example.test', :'owner', :'owner', 'online', now() - interval '1 hour');
update private.recon_heartbeat set last_run_at = now() - interval '25 minutes';
select pg_temp.check(exists (select 1 from private.health_problems() where key = 'conciliacion_detenida:' || :'ev'), 'webhook fallando: 25 min avisa');
delete from private.webhook_events;
select pg_temp.check(not exists (select 1 from private.health_problems() where key = 'conciliacion_detenida:' || :'ev'), 'webhook bien: 25 min no avisa');
-- Alguien esperando (reserva vigente o transferencia avisada): la conciliación sigue cada 2 min.
update orders set reserved_until = now() - interval '1 minute' where status = 'pendiente';
update orders set transfer_reported_at = null where status = 'pendiente';
select pg_temp.check(not private.recon_someone_waiting(), 'nadie esperando');
update orders set status = 'pendiente', reserved_until = now() + interval '10 minutes' where buyer_name = 'Mov';
select pg_temp.check(private.recon_someone_waiting(), 'una reserva vigente: alguien espera');
update orders set status = 'anulada' where buyer_name = 'Mov';
-- La noche de la fiesta.
select pg_temp.check(not private.recon_party_night() or exists (select 1 from events e where not e.is_sandbox and e.id <> :'ev' and now() between e.starts_at - interval '3 hours' and coalesce(e.ends_at, e.starts_at + interval '12 hours') + interval '2 hours'), 'a 20 días no es la noche');
update events set starts_at = now() + interval '2 hours', ends_at = now() + interval '8 hours' where id = :'ev';
select pg_temp.check(private.recon_party_night(), '2 h antes: ya es la noche');
-- La noche, 6 minutos sin conciliar ya es alarma.
update private.recon_heartbeat set last_run_at = now() - interval '6 minutes';
select pg_temp.check(exists (select 1 from private.health_problems() where key = 'conciliacion_detenida:' || :'ev'), 'la noche: 6 min sin conciliar avisa');
update private.recon_heartbeat set last_run_at = now() - interval '2 minutes';
select pg_temp.check(not exists (select 1 from private.health_problems() where key = 'conciliacion_detenida:' || :'ev'), 'la noche: 2 min no avisa');
rollback;
select pg_temp.check(not has_function_privilege('authenticated', 'public.recon_finish(uuid,text,boolean,integer,timestamptz,text,integer)', 'execute'), 'recon_finish solo servicio');
\echo 'OK: conciliación como red del webhook'
