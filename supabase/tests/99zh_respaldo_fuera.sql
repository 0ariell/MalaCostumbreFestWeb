\set ON_ERROR_STOP on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
-- 02/12/2026 (F2.8): un respaldo por fecha (antes se pisaban) y lo que usa la copia fuera de la base.
begin;
insert into events (id, name, starts_at, venue, status, is_sandbox, capacity)
  values ('e0000000-0000-0000-0000-0000000000f8', 'Otra fecha', now() + interval '30 days', 'Lugar', 'borrador', false, 100);
delete from private.backups where taken_at > now() - interval '1 day';
select private.backup_daily() as n \gset
select pg_temp.check((select count(distinct event_id) from private.backups where taken_at > now() - interval '1 minute')
  = (select count(*) from events where not is_sandbox), 'cada fecha real tiene su respaldo del día (no se pisan)');
select pg_temp.check(not exists (select 1 from private.backups b join events e on e.id = b.event_id where e.is_sandbox and b.taken_at > now() - interval '1 minute'),
  'la fiesta de prueba no se respalda');
select pg_temp.check(jsonb_array_length(public.backup_worker_list()) >= 2, 'la función de copia ve los respaldos del día');
select pg_temp.check(public.backup_worker_data(:'ev', (select slot from private.backups where event_id = :'ev' order by taken_at desc limit 1)) ? 'orders',
  'trae el contenido del respaldo');
select pg_temp.check(public.backup_worker_authorize((select worker_token from private.backup_state)), 'la clave propia sirve');
select pg_temp.check(not public.backup_worker_authorize(repeat('a', 64)), 'otra clave no sirve');
set role authenticated;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
select pg_temp.check(pg_temp.err('select public.backup_worker_list()') like '%permission denied%', 'una persona con sesión no puede leer respaldos');
reset role;
-- Alarma: sin copia afuera en 26 h, avisa en las fechas abiertas; con copia reciente, no.
update events set status = 'en_venta' where id = :'ev';
update private.backup_state set last_ok_at = now() - interval '2 days';
select pg_temp.check(exists (select 1 from private.health_problems() where key = 'respaldo_atrasado:' || :'ev'), 'avisa si la copia está atrasada');
update private.backup_state set last_ok_at = now();
select pg_temp.check(not exists (select 1 from private.health_problems() where key like 'respaldo_atrasado:%'), 'no avisa con la copia al día');
-- Conciliación: sin compras recientes, una corrida de hace 1 h no es alarma; de hace 8 h, sí.
-- (F3.4: la alarma mira el latido de la conciliación, no el historial; la fiesta no es esta noche.)
update events set starts_at = now() + interval '20 days', ends_at = now() + interval '20 days 6 hours' where id = :'ev';
delete from private.recon_heartbeat;
insert into private.recon_heartbeat (event_id, last_run_at, ok, source) values (:'ev', now() - interval '1 hour', true, 'auto');
update orders set created_at = now() - interval '10 days' where created_at > now() - interval '3 days';
update bar_sales set at = now() - interval '10 days' where at > now() - interval '3 days';
select pg_temp.check(not exists (select 1 from private.health_problems() where key like 'conciliacion_detenida:%'), 'sin movimiento, 1 h sin conciliar no es alarma');
update private.recon_heartbeat set last_run_at = now() - interval '8 hours';
select pg_temp.check(exists (select 1 from private.health_problems() where key = 'conciliacion_detenida:' || :'ev'), 'sin movimiento, 8 h sin conciliar sí');
rollback;
\echo 'OK: respaldo por fecha y copia fuera de la base'
