-- Inventario de barra: conteo de apertura y cierre contra lo vendido, con reposiciones y mermas.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
\set lead '00000000-0000-0000-0000-0000000000f3'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into auth.users (id, email) values (:'lead', 'lead@mail.test') on conflict do nothing;
insert into profiles (id, name, email) values (:'lead', 'Encargada', 'lead@mail.test') on conflict (id) do nothing;
insert into event_roles (user_id, event_id, role, active, bar_lead) values (:'lead', :'ev', 'barra', true, true) on conflict (user_id, event_id, role) do update set active = true, bar_lead = true;
insert into event_roles (user_id, event_id, role, active) values (:'bar', :'ev', 'barra', true) on conflict (user_id, event_id, role) do update set active = true;
update bar_shifts set closed_at = now(), counted_cash = 0, expected_cash = 0, difference = 0, cash_sales = 0, withdrawals = 0 where closed_at is null and user_id = :'bar';
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra I', 0, gen_random_uuid());
insert into bar_products (id, event_id, name, category, price) values
  ('f0000000-0000-0000-0000-0000000000d1', :'ev', 'Fernet inv', 'botellas', 30000),
  ('f0000000-0000-0000-0000-0000000000d2', :'ev', 'Cerveza x2 inv', 'cervezas', 10000),
  ('f0000000-0000-0000-0000-0000000000d3', :'ev', 'Trago inv', 'tragos', 5000) on conflict do nothing;

set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select set_bar_stock_tracking(%L, %L, true, 0)', :'ev', 'f0000000-0000-0000-0000-0000000000d1')) like 'Las unidades%', 'unidades inválidas');
select set_bar_stock_tracking(:'ev', 'f0000000-0000-0000-0000-0000000000d1', true, 1);
select set_bar_stock_tracking(:'ev', 'f0000000-0000-0000-0000-0000000000d2', true, 2);
-- Un barman no cuenta ni mira el inventario.
select pg_temp.as_user(:'bar');
select pg_temp.check(pg_temp.err(format('select bar_stock_status(%L)', :'ev')) like 'Sin permiso%', 'el barman no ve el inventario');
select pg_temp.check(pg_temp.err(format($q$select bar_stock_count(%L, 'apertura', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":10}]')$q$, :'ev')) like 'Solo un encargado%', 'el barman no cuenta');
select pg_temp.check(pg_temp.err(format('select set_bar_stock_tracking(%L, %L, true, 1)', :'ev', 'f0000000-0000-0000-0000-0000000000d3')) like 'Sin permiso%', 'el barman no marca productos');
-- La encargada cuenta la apertura. El trago no se cuenta: no se acepta.
select pg_temp.as_user(:'lead');
select pg_temp.check(pg_temp.err(format($q$select bar_stock_count(%L, 'apertura', '[{"product_id":"f0000000-0000-0000-0000-0000000000d3","qty":3}]')$q$, :'ev')) like 'Hay un producto que no se cuenta%', 'un producto que no se cuenta no se acepta');
select pg_temp.check(pg_temp.err(format($q$select bar_stock_count(%L, 'apertura', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":-4}]')$q$, :'ev')) like 'Revisá las cantidades%', 'cantidad negativa');
select pg_temp.check((bar_stock_count(:'ev', 'apertura', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":10,"ref":"c0000000-0000-0000-0000-000000000001"},{"product_id":"f0000000-0000-0000-0000-0000000000d2","qty":20,"ref":"c0000000-0000-0000-0000-000000000002"}]')->>'guardados')::int = 2, 'guarda la apertura');
select pg_temp.check((bar_stock_count(:'ev', 'apertura', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":10,"ref":"c0000000-0000-0000-0000-000000000001"}]')->>'guardados')::int = 0, 'repetir el mismo conteo no lo duplica');
-- La prueba corre en una sola transacción: la apertura se lleva a hace 2 horas para que las ventas queden después de ella.
reset role;
alter table bar_stock_counts disable trigger bar_stock_guard;
update bar_stock_counts set at = now() - interval '2 hours' where kind = 'apertura';
alter table bar_stock_counts enable trigger bar_stock_guard;
set role authenticated;
-- Se vende: 4 Fernet y 3 de "cerveza x2" (6 unidades); una venta de Fernet se deshace.
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","quantity":4}]', 'efectivo', 'Barra I', 'a0000000-0000-0000-0000-0000000000e1');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000d2","quantity":3}]', 'efectivo', 'Barra I', 'a0000000-0000-0000-0000-0000000000e2');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","quantity":2}]', 'efectivo', 'Barra I', 'a0000000-0000-0000-0000-0000000000e3');
select bar_void_v2('a0000000-0000-0000-0000-0000000000e3', 'me equivoqué');
select pg_temp.as_user(:'lead');
select bar_stock_count(:'ev', 'reposicion', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":2}]');
select bar_stock_count(:'ev', 'merma', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":1}]', 'se rompió una');
reset role;
alter table bar_stock_counts disable trigger bar_stock_guard;
update bar_stock_counts set at = now() - interval '1 hour' where kind in ('reposicion', 'merma');
alter table bar_stock_counts enable trigger bar_stock_guard;
set role authenticated;
select pg_temp.as_user(:'lead');
select (select x from jsonb_array_elements(bar_stock_status(:'ev')) x where x->>'nombre' = 'Fernet inv') as fer \gset
select pg_temp.check((:'fer'::jsonb->>'vendidas')::int = 4, 'lo vendido no cuenta la venta deshecha');
select pg_temp.check((:'fer'::jsonb->>'deberia')::int = 7, 'debería quedar: 10 + 2 entraron - 1 rota - 4 vendidas = 7');
select pg_temp.check(:'fer'::jsonb->>'faltan' is null, 'sin conteo de cierre todavía no hay faltante');
-- Cierre: quedan 4 (faltan 3 botellas) y de las cervezas 14 (justo).
select bar_stock_count(:'ev', 'cierre', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":4},{"product_id":"f0000000-0000-0000-0000-0000000000d2","qty":14}]');
select (select x from jsonb_array_elements(bar_stock_status(:'ev')) x where x->>'nombre' = 'Fernet inv') as fer \gset
select (select x from jsonb_array_elements(bar_stock_status(:'ev')) x where x->>'nombre' = 'Cerveza x2 inv') as cer \gset
select pg_temp.check((:'fer'::jsonb->>'faltan')::int = 3, 'faltan 3 botellas de Fernet');
select pg_temp.check((:'cer'::jsonb->>'vendidas')::int = 6 and (:'cer'::jsonb->>'faltan')::int = 0, 'el producto x2 gasta 2 unidades por venta y cierra justo');
-- Corregir un conteo: se carga uno nuevo y vale el último. Los anteriores no se tocan.
select bar_stock_count(:'ev', 'cierre', '[{"product_id":"f0000000-0000-0000-0000-0000000000d1","qty":7}]');
select pg_temp.check((select (x->>'faltan')::int from jsonb_array_elements(bar_stock_status(:'ev')) x where x->>'nombre' = 'Fernet inv') = 0, 'vale el último conteo');
reset role;
select pg_temp.check(pg_temp.err($q$update bar_stock_counts set qty = 1$q$) like 'Los conteos de inventario no se modifican%', 'los conteos no se modifican');
select pg_temp.check(pg_temp.err($q$delete from bar_stock_counts$q$) like 'Los conteos de inventario no se modifican%', 'los conteos no se borran');
-- El dueño lo ve junto con las cajas.
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(jsonb_array_length(bar_control(:'ev')->'inventario') = 2, 'el control del dueño incluye el inventario');
reset role;
rollback;
\echo 'OK: inventario de barra'
