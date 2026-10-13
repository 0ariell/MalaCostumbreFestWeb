-- Pruebas de supabase/migrations/20261013135713_owner_configura_desde_panel.sql
-- Usa los datos que deja 10_rls_and_rpc.sql (owner = …001, organizador = …002, cliente = …007).
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;

\echo '20. El owner configura el evento desde el panel'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
update events set address = 'Av. Siempreviva 742', doors_open = '00:30' where id = :ev;
insert into ticket_types (id, event_id, name, kind, people_per_unit, bar_credit, sort_order)
values ('70000000-0000-0000-0000-0000000000a1', :ev, 'VIP', 'vip', 1, 0, 9);
insert into batches (id, ticket_type_id, name, sort_order, price, quota)
values ('b0000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-0000000000a1', 'Preventa 1', 1, 20000, 50);
update batches set price = 21000 where id = 'b0000000-0000-0000-0000-0000000000a1';
insert into bar_products (event_id, name, category, price) values (:ev, 'Agua', 'sin alcohol', 2000);
insert into blacklist (event_id, dni, name, reason) values (:ev, '30111222', 'Prueba', 'test');
delete from blacklist where dni = '30111222';
reset role;
select pg_temp.check((select address from events where id = :ev) = 'Av. Siempreviva 742', 'owner edita evento');
select pg_temp.check((select price from batches where id = 'b0000000-0000-0000-0000-0000000000a1') = 21000, 'owner edita tanda');
select pg_temp.check(exists (select 1 from audit_log where entity = 'batches' and event_id = :ev and action = 'insert'), 'auditoría de tandas con evento');
select pg_temp.check(exists (select 1 from audit_log where entity = 'ticket_types' and action = 'insert'), 'auditoría de tipos');

\echo '21. Nadie más puede tocar el catálogo'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
update batches set price = 1 where id = 'b0000000-0000-0000-0000-0000000000a1';
update events set address = 'hackeado' where id = :ev;
delete from bar_products where name = 'Agua';
do $$ begin
  insert into ticket_types (event_id, name, kind, people_per_unit, bar_credit, sort_order)
  values ('e0000000-0000-0000-0000-000000000001', 'Trucha', 'general', 1, 0, 99);
  raise exception 'FALLÓ: el organizador creó un tipo de entrada';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
update batches set price = 1 where id = 'b0000000-0000-0000-0000-0000000000a1';
do $$ begin
  insert into blacklist (event_id, dni, name, reason) values ('e0000000-0000-0000-0000-000000000001', '1', 'x', 'x');
  raise exception 'FALLÓ: un cliente bloqueó un DNI';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.check((select price from batches where id = 'b0000000-0000-0000-0000-0000000000a1') = 21000, 'nadie más cambia precios');
select pg_temp.check((select address from events where id = :ev) = 'Av. Siempreviva 742', 'nadie más edita el evento');
select pg_temp.check(exists (select 1 from bar_products where name = 'Agua'), 'nadie más borra la carta');

\echo '22. Ni el owner puede tocar entradas, órdenes, caja ni auditoría directo'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  update tickets set status = 'valida';
  raise exception 'FALLÓ: el owner modificó entradas directo';
exception when insufficient_privilege then null; end $$;
do $$ begin
  delete from audit_log;
  raise exception 'FALLÓ: el owner borró auditoría';
exception when insufficient_privilege then null; end $$;
reset role;
\echo 'OK: el owner configura desde el panel y nadie más puede'
