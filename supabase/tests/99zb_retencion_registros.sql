\set ON_ERROR_STOP on
-- Retención de registros técnicos (20261201003936): borra corridas viejas de conciliación y nada más.
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
begin;
insert into recon_runs(event_id, source, started_at, ok, message) values
  ('e0000000-0000-0000-0000-000000000001','manual', now() - interval '40 days', true,  'vieja ok'),
  ('e0000000-0000-0000-0000-000000000001','manual', now() - interval '40 days', false, 'vieja con error'),
  ('e0000000-0000-0000-0000-000000000001','manual', now() - interval '100 days', false, 'muy vieja con error'),
  ('e0000000-0000-0000-0000-000000000001','manual', now() - interval '1 day', true,  'reciente');
select (select count(*) from orders) as orders_antes \gset
select private.purge_technical_logs() as r \gset
select pg_temp.check(not exists(select 1 from recon_runs where message in ('vieja ok','muy vieja con error')), 'borra corridas viejas');
select pg_temp.check(exists(select 1 from recon_runs where message = 'vieja con error'), 'guarda las fallidas hasta 90 días');
select pg_temp.check(exists(select 1 from recon_runs where message = 'reciente'), 'no toca las recientes');
select pg_temp.check((select count(*) from orders) = :orders_antes, 'no toca datos del negocio');
select pg_temp.check(not has_function_privilege('anon', 'private.purge_technical_logs()', 'execute')
  and not has_function_privilege('authenticated', 'private.purge_technical_logs()', 'execute'), 'nadie de afuera la ejecuta');
rollback;
\echo 'OK: retención de registros técnicos'
