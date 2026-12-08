\ir _viejas_abrir.sql
-- Pruebas de *_sincronizacion_incremental.sql (usa los datos de 10, 20 y 22)
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
\echo '26. Marcadores por tabla y "solo lo que cambió"'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select sync_markers(:ev) as m1 \gset
select pg_temp.check((:'m1')::jsonb ? 'tickets' and (:'m1')::jsonb ? 'audit_log', 'los marcadores traen todas las tablas');
select clock_timestamp() as t0 \gset
update batches set price = 1700 where ticket_type_id = '70000000-0000-0000-0000-0000000000c1' and name = 'A';
select sync_markers(:ev) as m2 \gset
select pg_temp.check((:'m1')::jsonb -> 'batches' <> (:'m2')::jsonb -> 'batches', 'cambió el marcador de tandas');
select pg_temp.check((:'m1')::jsonb -> 'tickets' = (:'m2')::jsonb -> 'tickets', 'no cambió el de entradas');
select pg_temp.check((select count(*) from batches where updated_at > :'t0') = 1, 'el delta trae solo la tanda cambiada');
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(sync_markers(:ev) is null, 'sin rol no hay marcadores');
reset role;

\echo '27. Historial compacto, sin perder lo importante'
select pg_temp.check((select detail -> 'cambios' -> 'price' from audit_log where entity = 'batches' order by id desc limit 1) = '[1500, 1700]'::jsonb,
  'el historial guarda precio antes y después');
select pg_temp.check((select detail -> 'cambios' ? 'name' from audit_log where entity = 'batches' order by id desc limit 1) = false,
  'no guarda los campos que no cambiaron');
select count(*) as a1 from audit_log \gset
update batches set sold = sold + 1 where ticket_type_id = '70000000-0000-0000-0000-0000000000c1' and name = 'A';
select pg_temp.check((select count(*) from audit_log) = :a1, 'una venta (contador) no llena el historial');
update batches set sold = sold - 1, quota = quota + 5 where ticket_type_id = '70000000-0000-0000-0000-0000000000c1' and name = 'A';
select pg_temp.check((select count(*) from audit_log) = :a1 + 1, 'un cambio de cupo sí se registra');
\echo 'OK: sincronización incremental e historial compacto'
\ir _viejas_cerrar.sql
