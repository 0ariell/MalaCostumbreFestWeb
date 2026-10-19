-- Conciliación con Mercado Pago: compras por número de pago, barra por monto y hora, errores, pagos sueltos y conciliación a mano.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.recon(p_item uuid) returns text language sql as $$
  select coalesce((select status from recon_items where ref_id = p_item), 'sin_conciliar') $$;
grant all on all tables in schema pg_temp to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into event_roles (user_id, event_id, role, active) values (:'bar', :'ev', 'barra', true) on conflict (user_id, event_id, role) do update set active = true;
update bar_shifts set closed_at = now(), counted_cash = 0, expected_cash = 0, difference = 0, cash_sales = 0, withdrawals = 0 where closed_at is null and user_id = :'bar';
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra M', 0, gen_random_uuid());
insert into bar_products (id, event_id, name, category, price) values ('f0000000-0000-0000-0000-0000000000a1', :'ev', 'Trago MP', 'tragos', 10000) on conflict do nothing;
update events set status = 'en_venta', capacity = 100000, starts_at = now() + interval '30 days', settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable)
  values (:'ev', 'Test conciliación', 'general', '', 1, 0, 10, 'comun', true, true) returning id as tt \gset
insert into batches(ticket_type_id, name, price, service_fee, quota, sort_order) values (:'tt', 'T', 5000, 0, 100, 1);

-- Ventas de barra por transferencia: tres de $10.000 (una vieja sin pago), una de $7.000 y una en efectivo.
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000a1","quantity":1}]', 'qr_mp', 'Barra M', 'b1000000-0000-0000-0000-000000000001') as s1 \gset
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000a1","quantity":1}]', 'qr_mp', 'Barra M', 'b1000000-0000-0000-0000-000000000002') as s2 \gset
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000a1","quantity":1}]', 'qr_mp', 'Barra M', 'b1000000-0000-0000-0000-000000000003') as s3 \gset
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000a1","quantity":1}]', 'efectivo', 'Barra M', 'b1000000-0000-0000-0000-000000000004') as s4 \gset
reset role;
select (:'s1'::jsonb->>'sale_id')::uuid as id1, (:'s2'::jsonb->>'sale_id')::uuid as id2, (:'s3'::jsonb->>'sale_id')::uuid as id3, (:'s4'::jsonb->>'sale_id')::uuid as id4 \gset
-- La venta 3 es de hace 40 minutos; la 1 y la 2 de hace 5.
update bar_sales set at = now() - interval '5 minutes' where id in (:'id1', :'id2');
update bar_sales set at = now() - interval '40 minutes' where id = :'id3';

-- Una compra online pagada con Mercado Pago.
select create_order_for('00000000-0000-0000-0000-0000000000e1', :'ev', format('[{"ticket_type_id":"%s","quantity":2}]', :'tt')::jsonb, '{"name":"Compra MP","dni":"41000111","email":"mp@mail.test"}') as ord \gset
select confirm_mp_payment(:'ord', 'MPAY-1', 'approved', (select total from orders where id = :'ord'), 'ARS');
select total as ord_total from orders where id = :'ord' \gset

-- Mercado Pago trajo: el pago de la compra, un pago de $10.000 (hace 4 min), uno de $9.000 suelto y otro de $10.000 de hace 38 min.
select recon_ingest(:'ev', jsonb_build_array(
  jsonb_build_object('id', 'MPAY-1', 'status', 'approved', 'amount', :'ord_total', 'fee', 400, 'net', :'ord_total' - 400, 'payment_method', 'visa', 'external_reference', :'ord', 'date_approved', now() - interval '1 hour'),
  jsonb_build_object('id', 'T-1', 'status', 'approved', 'amount', 10000, 'operation_type', 'money_transfer', 'payer_name', 'Juan Pérez', 'date_approved', now() - interval '4 minutes'),
  jsonb_build_object('id', 'T-2', 'status', 'approved', 'amount', 9000, 'operation_type', 'money_transfer', 'payer_name', 'Ana Gómez', 'date_approved', now() - interval '3 minutes'),
  jsonb_build_object('id', 'T-3', 'status', 'approved', 'amount', 10000, 'operation_type', 'money_transfer', 'payer_name', 'Beto', 'date_approved', now() - interval '38 minutes')));
select pg_temp.check((select count(*) from mp_payments) >= 4, 'se guardan los pagos de Mercado Pago');
select recon_finish(:'ev', 'auto', true, 4, now() - interval '3 days') as run \gset

select pg_temp.check(pg_temp.recon(:'ord') = 'conciliada', 'la compra con Mercado Pago queda conciliada por su número de pago');
select pg_temp.check(pg_temp.recon(:'id1') = 'conciliada', 'una venta de barra de $10.000 se concilia con el pago de $10.000 más cercano en hora');
select pg_temp.check((select payment_id from recon_items where ref_id = :'id1') = 'T-1', 'la reciente toma el pago de hace 4 minutos');
select pg_temp.check(pg_temp.recon(:'id3') = 'conciliada' and (select payment_id from recon_items where ref_id = :'id3') = 'T-3', 'la de hace 40 minutos toma el pago de hace 38');
select pg_temp.check(pg_temp.recon(:'id2') = 'sin_conciliar', 'la otra reciente queda sin conciliar: todavía no hay pago y es muy nueva para dar error');
select pg_temp.check(pg_temp.recon(:'id4') = 'sin_conciliar' and not exists (select 1 from recon_items where ref_id = :'id4'), 'el efectivo no se concilia con Mercado Pago');
select pg_temp.check((select ok and matched = 3 from recon_runs order by id desc limit 1), 'la corrida queda anotada');

-- Pasan 25 minutos: la venta 2 sigue sin pago → error. Después llega el pago tarde → se concilia sola.
update bar_sales set at = now() - interval '25 minutes' where id = :'id2';
select recon_finish(:'ev', 'auto', true, 4, now() - interval '3 days');
select pg_temp.check(pg_temp.recon(:'id2') = 'error', 'sin pago pasados 20 minutos: error en conciliación');
select pg_temp.check((select note from recon_items where ref_id = :'id2') like 'No encontramos un pago%', 'el error explica qué pasó');
select recon_ingest(:'ev', jsonb_build_array(jsonb_build_object('id', 'T-4', 'status', 'approved', 'amount', 10000, 'payer_name', 'Cora', 'date_approved', now() - interval '20 minutes')));
select recon_finish(:'ev', 'auto', true, 1, now() - interval '3 days');
select pg_temp.check(pg_temp.recon(:'id2') = 'conciliada', 'la plata llegó tarde: el error se corrige solo');
-- Si Mercado Pago no respondió, no se inventan errores.
update bar_sales set at = now() - interval '2 hours' where id = :'id1';
delete from recon_items where ref_id = :'id1' and false;
select recon_finish(:'ev', 'auto', false, 0, now() - interval '3 days', 'Mercado Pago no respondió');
select pg_temp.check((select not ok and message like 'Mercado Pago no respondió%' from recon_runs order by id desc limit 1), 'una corrida fallida queda anotada sin cambiar nada');

-- Un pago ya conciliado que después se devuelve en Mercado Pago pasa a error (las entradas siguen válidas).
select recon_ingest(:'ev', jsonb_build_array(jsonb_build_object('id', 'MPAY-1', 'status', 'refunded', 'amount', :'ord_total', 'fee', 400, 'external_reference', :'ord', 'date_approved', now() - interval '1 hour')));
select recon_finish(:'ev', 'auto', true, 1, now() - interval '3 days') as run2 \gset
select pg_temp.check(pg_temp.recon(:'ord') = 'error' and (select note from recon_items where ref_id = :'ord') like 'Devuelto en Mercado Pago%', 'si se devuelve en Mercado Pago, la compra pasa a error');
select pg_temp.check((:'run2'::jsonb->>'conciliadas')::int = 0, 'una corrida sin novedades no vuelve a contar lo ya conciliado');

-- Pagos sueltos: T-2 ($9.000) no tiene venta.
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check((select count(*) from jsonb_array_elements(recon_unmatched_payments(:'ev')) x where x->>'id' = 'T-2') = 1, 'el pago de $9.000 aparece como plata sin venta');
select pg_temp.check((select count(*) from jsonb_array_elements(recon_unmatched_payments(:'ev')) x where x->>'id' = 'MPAY-1') = 0, 'el pago de una compra no aparece como suelto');
select pg_temp.check(pg_temp.err(format('select recon_ignore_payment(%L, %L, %L)', :'ev', 'T-2', '')) like 'Escribí una nota%', 'descartar pide nota');
select recon_ignore_payment(:'ev', 'T-2', 'Me lo mandó un amigo');
select pg_temp.check((select count(*) from jsonb_array_elements(recon_unmatched_payments(:'ev')) x where x->>'id' = 'T-2') = 0, 'un pago descartado deja de aparecer');

-- Transacciones: barra y entradas, con sus estados.
select transactions_overview(:'ev', 'barra') as tb \gset
select pg_temp.check((:'tb'::jsonb->'totales'->>'cantidad_conciliada')::int = 3, 'en barra hay 3 conciliadas');
select pg_temp.check((:'tb'::jsonb->'totales'->>'cantidad_no_aplica')::int >= 1, 'el efectivo figura como no aplica');
select pg_temp.check((select x->>'recon' from jsonb_array_elements(:'tb'::jsonb->'filas') x where x->>'id' = :'id4') = 'no_aplica', 'la fila de efectivo no se concilia');
select transactions_overview(:'ev', 'barra', 'error') as te \gset
select pg_temp.check((:'te'::jsonb->'totales'->>'filas')::int = 0, 'ya no quedan errores');
select transactions_overview(:'ev', 'entradas', null, null, 'Compra MP') as ten \gset
select pg_temp.check(jsonb_array_length(:'ten'::jsonb->'filas') = 1 and (:'ten'::jsonb->'filas'->0->>'recon') = 'error', 'la compra devuelta en Mercado Pago aparece verificada pero con error en la conciliación');
select pg_temp.check((:'ten'::jsonb->'filas'->0->>'state') = 'verificada' and (:'ten'::jsonb->'filas'->0->>'mp_fee')::numeric = 400, 'trae la comisión de Mercado Pago');
select pg_temp.check(pg_temp.err(format('select transactions_overview(%L, %L)', :'ev', 'otra')) like 'Sección inválida%', 'sección inválida');

-- Conciliar a mano y dar por buena.
reset role;
update bar_sales set at = now() - interval '1 hour' where id = :'id1';
delete from recon_items where ref_id = :'id1' and status = 'conciliada' and false;
set role authenticated;
select pg_temp.as_user(:'bar');
select pg_temp.check(pg_temp.err(format('select recon_accept(%L, %L, %L, %L)', :'ev', 'barra', :'id4', 'ok')) like 'Sin permiso%', 'un barman no concilia');
select pg_temp.check(pg_temp.err(format('select transactions_overview(%L, %L)', :'ev', 'barra')) like 'Sin permiso%', 'un barman no ve transacciones');
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select recon_accept(%L, %L, %L, %L)', :'ev', 'barra', :'id4', '')) like 'Escribí una nota%', 'darla por buena pide nota');
select recon_accept(:'ev', 'barra', :'id4', 'Cobré la transferencia en otra cuenta');
select pg_temp.check(pg_temp.recon(:'id4') = 'manual', 'queda verificada a mano');
select pg_temp.check(pg_temp.err(format('select recon_link(%L, %L, %L, %L)', :'ev', 'barra', :'id1', 'T-3')) like 'Ese pago ya está conciliado%', 'un pago no se usa dos veces');
reset role;
rollback;
\echo 'OK: conciliación con Mercado Pago'
