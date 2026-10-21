-- Barra: costo de bebidas cerradas y ganancia.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into bar_products (event_id, name, category, price, active, track_stock) values (:'ev', 'Botella R', 'botellas', 100000, true, true) returning id as pb \gset
insert into bar_products (event_id, name, category, price, active) values (:'ev', 'Trago R', 'tragos', 8000, true) returning id as pt \gset
insert into bar_products (event_id, name, category, price, active, track_stock) values (:'ev', 'Cerveza R', 'cervezas', 6000, true, true) returning id as pc \gset

\echo '99r. Costo de la barra'
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check(pg_temp.err(format('select set_bar_product_cost(%L, 40000)', :'pb')) like 'Solo un dueño%', 'solo dueños cargan costos');
select pg_temp.check(not exists (select 1 from bar_product_costs), 'el costo no se ve sin ser dueño');
select pg_temp.as_user(:'owner');
select set_bar_product_cost(:'pb', 40000);
select pg_temp.check((select unit_cost = 40000 from bar_product_costs where product_id = :'pb'), 'el dueño carga el costo');
reset role;

\set bar '00000000-0000-0000-0000-000000000006'
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra 1', 0, gen_random_uuid()) on conflict do nothing;
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'owner', 'Barra 2', 0, gen_random_uuid()) on conflict do nothing;
-- Venta 1: 2 botellas + 1 trago, sin beneficio. Venta 2: 1 botella con 50% de beneficio. Venta 3: anulada.
insert into bar_sales (event_id, station, items, total, from_wallet, paid_extra, extra_method, at, by, client_ref, discount)
values (:'ev', 'Barra 1', jsonb_build_array(jsonb_build_object('product_id', :'pb', 'quantity', 2, 'unit_price', 100000), jsonb_build_object('product_id', :'pt', 'quantity', 1, 'unit_price', 8000)),
        208000, 0, 208000, 'efectivo', now(), :'bar', gen_random_uuid(), 0),
       (:'ev', 'Barra 2', jsonb_build_array(jsonb_build_object('product_id', :'pb', 'quantity', 1, 'unit_price', 100000)),
        50000, 0, 50000, 'efectivo', now(), :'owner', gen_random_uuid(), 50000);
insert into bar_sales (event_id, station, items, total, from_wallet, paid_extra, extra_method, at, by, client_ref, discount, voided_at)
values (:'ev', 'Barra 1', jsonb_build_array(jsonb_build_object('product_id', :'pb', 'quantity', 5, 'unit_price', 100000)), 500000, 0, 500000, 'efectivo', now(), :'bar', gen_random_uuid(), 0, now());

set role authenticated;
select pg_temp.as_user(:'owner');
select bar_margin(:'ev') as m \gset
select pg_temp.as_user(:'door');
select pg_temp.check(pg_temp.err(format('select bar_margin(%L)', :'ev')) like 'Sin permiso%', 'solo dueños ven la ganancia');
reset role;
select pg_temp.check((:'m'::jsonb->>'unidades')::int = 3, 'cuenta 3 botellas (sin el trago ni la anulada)');
select pg_temp.check((:'m'::jsonb->>'costo')::int = 120000, 'costo 3 × 40.000');
select pg_temp.check((:'m'::jsonb->>'cobrado')::int = 250000, 'cobrado 200.000 + 50.000 (el beneficio se descuenta)');
select pg_temp.check(jsonb_array_length(:'m'::jsonb->'por_caja') = 2, 'separado por caja');
select pg_temp.check((:'m'::jsonb->'sin_costo') ? 'Cerveza R' and not ((:'m'::jsonb->'sin_costo') ? 'Botella R'), 'avisa qué se cuenta y no tiene costo');

-- Sacar el costo: deja de contar.
set role authenticated;
select pg_temp.as_user(:'owner');
select set_bar_product_cost(:'pb', null);
select pg_temp.check((bar_margin(:'ev')->>'unidades')::int = 0, 'sin costo no cuenta');
select set_bar_product_cost(:'pb', 40000);
-- La fiesta de prueba copia los costos.
select sandbox_reset(:'ev') as sb \gset
reset role;
select pg_temp.check((select c.unit_cost = 40000 from bar_product_costs c join bar_products p on p.id = c.product_id where p.event_id = :'sb' and p.name = 'Botella R'), 'la prueba copia el costo');
\echo 'OK: costo de la barra'
rollback;
