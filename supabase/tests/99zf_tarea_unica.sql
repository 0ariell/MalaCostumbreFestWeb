\set ON_ERROR_STOP on
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
-- 02/12/2026 (F2.2): una tarea por minuto; si una parte falla, las demás siguen y la alarma lo cuenta.
begin;
select pg_temp.check((private.tick()->'fallas') = '[]'::jsonb, 'el tick corre sin fallas');
-- Se rompe una parte a propósito (solo dentro de esta prueba).
create or replace function private.push_tick() returns void language plpgsql as $$ begin raise exception 'roto a propósito'; end $$;
create temp table antes as select private.failed_jobs_last_hour() n;
select pg_temp.check((private.tick()->'fallas') ? 'avisos', 'informa la parte que falló');
select pg_temp.check(exists(select 1 from private.tick_errors where part = 'avisos' and error = 'roto a propósito'), 'anota el error');
select pg_temp.check(private.failed_jobs_last_hour() = (select n from antes) + 1, 'la alarma de tareas fallando lo cuenta');
-- Una reserva vencida igual se libera aunque otra parte falle.
select pg_temp.check(not exists(select 1 from orders where status = 'pendiente' and reserved_until < now()
  and not (pay_method = 'transferencia' and transfer_reported_at is not null and transfer_reported_at > now() - interval '48 hours')),
  'las reservas vencidas se liberan igual');
rollback;
\echo 'OK: tarea única por minuto, con fallas aisladas y contadas'
