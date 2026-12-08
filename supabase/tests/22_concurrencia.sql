\ir _viejas_abrir.sql
-- Pruebas de *_concurrencia_y_sincronizacion.sql (usa los datos de 10 y 20)
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
\echo '24. Orden asignado por la base y nombres únicos'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
insert into ticket_types (id, event_id, name, kind, people_per_unit, bar_credit, sort_order)
values ('70000000-0000-0000-0000-0000000000c1', :ev, 'Concurrencia', 'general', 1, 0, 1);       -- el cliente manda 1: la base lo ignora
insert into batches (ticket_type_id, name, sort_order, price, quota) values ('70000000-0000-0000-0000-0000000000c1', 'A', 1, 1000, 10);
insert into batches (ticket_type_id, name, sort_order, price, quota) values ('70000000-0000-0000-0000-0000000000c1', 'B', 1, 1000, 10);
do $$ begin
  insert into batches (ticket_type_id, name, sort_order, price, quota) values ('70000000-0000-0000-0000-0000000000c1', ' b ', 9, 1000, 10);
  raise exception 'FALLÓ: se duplicó el nombre de una tanda';
exception when unique_violation then null; end $$;
do $$ begin
  insert into ticket_types (event_id, name, kind, people_per_unit, bar_credit, sort_order) values ('e0000000-0000-0000-0000-000000000001', 'concurrencia', 'general', 1, 0, 1);
  raise exception 'FALLÓ: se duplicó el nombre de un tipo';
exception when unique_violation then null; end $$;
reset role;
select pg_temp.check((select sort_order from ticket_types where id = '70000000-0000-0000-0000-0000000000c1') > 1, 'el orden del tipo lo pone la base');
select pg_temp.check((select array_agg(sort_order order by name) from batches where ticket_type_id = '70000000-0000-0000-0000-0000000000c1') = '{1,2}', 'tandas 1 y 2 sin repetir');

\echo '25. data_version: cambia con los cambios y solo responde al equipo'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select data_version(:ev) as v1 \gset
update batches set price = 1500 where ticket_type_id = '70000000-0000-0000-0000-0000000000c1' and name = 'A';
select pg_temp.check(data_version(:ev) <> :'v1', 'la versión cambia al editar una tanda');
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');   -- sin rol
select pg_temp.check(data_version(:ev) is null, 'un usuario sin rol no recibe la versión');
reset role;
\echo 'OK: orden sin repetidos, nombres únicos y versión para sincronizar'
\ir _viejas_cerrar.sql
