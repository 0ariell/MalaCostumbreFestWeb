\ir _viejas_abrir.sql
-- Control de barra: caja por persona, cierre a ciegas, retiros, anulaciones con motivo y pedidos al encargado.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
\set bar2 '00000000-0000-0000-0000-0000000000f2'
\set lead '00000000-0000-0000-0000-0000000000f3'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into auth.users (id, email) values (:'bar2', 'bar2@mail.test'), (:'lead', 'lead@mail.test') on conflict do nothing;
insert into profiles (id, name, email) values (:'bar2', 'Barman Dos', 'bar2@mail.test'), (:'lead', 'Encargada', 'lead@mail.test') on conflict (id) do nothing;
insert into event_roles (user_id, event_id, role, active, bar_lead) values (:'bar2', :'ev', 'barra', true, false), (:'lead', :'ev', 'barra', true, true) on conflict do nothing;
insert into event_roles (user_id, event_id, role, active) values (:'bar', :'ev', 'barra', true) on conflict (user_id, event_id, role) do update set active = true;
update event_roles set bar_lead = true where user_id = :'lead' and event_id = :'ev' and role = 'barra';
insert into bar_products (id, event_id, name, category, price) values ('f0000000-0000-0000-0000-0000000000c1', :'ev', 'Fernet caja', 'aperitivos', 10000) on conflict do nothing;
-- Si queda una caja abierta de pruebas anteriores, se cierra para empezar limpio.
update bar_shifts set closed_at = now(), counted_cash = 0, expected_cash = 0, difference = 0, cash_sales = 0, withdrawals = 0 where closed_at is null and user_id in (:'bar', :'bar2', :'lead');

set role authenticated;
select pg_temp.as_user(:'bar');
-- Sin caja abierta no se cobra.
select pg_temp.check(pg_temp.err(format($q$select bar_charge_v2(%L, null, '[{"product_id":"f0000000-0000-0000-0000-0000000000c1","quantity":1}]', 'efectivo', 'Barra A', gen_random_uuid())$q$, :'ev')) like 'Abrí tu caja%', 'sin caja abierta no se cobra: ' || pg_temp.err(format($q$select bar_charge_v2(%L, null, '[{"product_id":"f0000000-0000-0000-0000-0000000000c1","quantity":1}]', 'efectivo', 'Barra A', gen_random_uuid())$q$, :'ev')));
-- Abrir caja: repetir con la misma referencia no abre otra; con otra referencia devuelve la misma.
select gen_random_uuid() as ref1 \gset
select bar_shift_open(:'ev', 'Barra A', 20000, :'ref1') as s1 \gset
select pg_temp.check((bar_shift_open(:'ev', 'Barra A', 20000, :'ref1')->>'id') = (:'s1'::jsonb->>'id'), 'abrir dos veces con la misma referencia: una sola caja');
select pg_temp.check((bar_shift_open(:'ev', 'Barra B', 5000, gen_random_uuid())->>'id') = (:'s1'::jsonb->>'id'), 'si ya tenés una caja abierta, esa es la tuya');
select pg_temp.check(pg_temp.err(format('select bar_shift_open(%L, %L, -5, gen_random_uuid())', :'ev', 'x')) like 'Revisá la plata%', 'un fondo negativo no vale');
-- Dos ventas: $20.000 en efectivo y $10.000 por transferencia.
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000c1","quantity":2}]', 'efectivo', 'Barra A', 'b0000000-0000-0000-0000-000000000001');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-0000000000c1","quantity":1}]', 'qr_mp', 'Barra A', 'b0000000-0000-0000-0000-000000000002');
select pg_temp.check((bar_me(:'ev')->'caja'->>'ventas')::int = 2, 'el barman ve cuántas ventas lleva');
select pg_temp.check(not (bar_me(:'ev')::text like '%esperado%'), 'el barman no ve cuánto debería haber');
select pg_temp.check(jsonb_array_length(bar_my_sales(:'ev')) = 2, 'el barman ve sus ventas');
select pg_temp.check(pg_temp.err(format('select bar_board(%L)', :'ev')) like 'Sin permiso%', 'el barman no ve las cajas de los demás');
select pg_temp.check(pg_temp.err(format('select bar_control(%L)', :'ev')) like 'Sin permiso%', 'el barman no ve el control del dueño');
select pg_temp.check(pg_temp.err(format('select bar_withdraw(%L, %L, 1000, gen_random_uuid())', :'ev', :'s1'::jsonb->>'id')) like 'Solo un encargado%', 'el barman no retira plata');
-- Deshacer: sin motivo no; con motivo y dentro de los 5 minutos, sí.
select pg_temp.check(pg_temp.err($q$select bar_void_v2('b0000000-0000-0000-0000-000000000002', '')$q$) like 'Escribí el motivo%', 'deshacer pide motivo');
select pg_temp.check((bar_void_v2('b0000000-0000-0000-0000-000000000002', 'me equivoqué')->>'estado') = 'anulada', 'dentro de los 5 minutos se deshace solo');
select pg_temp.check(pg_temp.err($q$select bar_void('b0000000-0000-0000-0000-000000000001')$q$) like 'Actualizá la app%', 'la función vieja ya no deshace');
-- Venta de hace 10 minutos (subida tarde): pasa a pedido.
reset role;
update bar_sales set at = now() - interval '20 minutes', accepted_at = now() - interval '20 minutes' where client_ref = 'b0000000-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_void_v2('b0000000-0000-0000-0000-000000000001', 'cobré mal') as v1 \gset
select pg_temp.check((:'v1'::jsonb->>'estado') = 'pedido', 'pasados los 5 minutos queda como pedido para el encargado');
reset role;
select pg_temp.check((select count(*) from bar_void_requests where status = 'pendiente') >= 1, 'el pedido queda guardado');
set role authenticated;
select pg_temp.as_user(:'bar');
select pg_temp.check((bar_void_v2('b0000000-0000-0000-0000-000000000001', 'cobré mal')->>'pedido') = (:'v1'::jsonb->>'pedido'), 'pedir dos veces no duplica el pedido');
select pg_temp.check(pg_temp.err(format('select bar_shift_close(%L, 0)', :'ev')) like 'Hay un pedido%', 'no se cierra la caja con un pedido pendiente');
-- Otro barman no puede deshacer ventas ajenas ni resolver pedidos.
select pg_temp.as_user(:'bar2');
select pg_temp.check(pg_temp.err($q$select bar_void_v2('b0000000-0000-0000-0000-000000000001', 'quiero')$q$) like 'Sin permiso%', 'otro barman no deshace ventas ajenas');
select pg_temp.check(pg_temp.err(format('select bar_void_decide(%L, true)', :'v1'::jsonb->>'pedido')) like 'Sin permiso%', 'otro barman no resuelve pedidos');
-- Encargada: ve las cajas abiertas, retira plata y resuelve el pedido.
select pg_temp.as_user(:'lead');
select pg_temp.check(bar_me(:'ev')->>'encargado' = 'true', 'la encargada sabe que lo es');
select pg_temp.check(jsonb_array_length(bar_board(:'ev')->'pedidos') >= 1, 've el pedido pendiente');
select pg_temp.check((select (c->>'esperado')::int from jsonb_array_elements(bar_board(:'ev')->'cajas') c where c->>'id' = :'s1'::jsonb->>'id') = 40000, 'caja esperada: fondo 20.000 + efectivo 20.000');
select gen_random_uuid() as wref \gset
select pg_temp.check((bar_withdraw(:'ev', (:'s1'::jsonb->>'id')::uuid, 15000, :'wref')->>'esperado')::int = 25000, 'el retiro baja lo esperado');
select pg_temp.check((bar_withdraw(:'ev', (:'s1'::jsonb->>'id')::uuid, 15000, :'wref')->>'repetido') = 'true', 'repetir el mismo retiro no lo duplica');
select pg_temp.check(pg_temp.err(format('select bar_withdraw(%L, %L, 0, gen_random_uuid())', :'ev', :'s1'::jsonb->>'id')) like 'Revisá el monto%', 'retiro en cero no vale');
select pg_temp.check((bar_void_decide((:'v1'::jsonb->>'pedido')::uuid, true, 'ok')->>'estado') = 'aprobada', 'la encargada aprueba el pedido');
select pg_temp.check((bar_void_decide((:'v1'::jsonb->>'pedido')::uuid, false)->>'repetido') = 'true', 'resolver dos veces no cambia nada');
reset role;
select pg_temp.check((select voided_at is not null and void_reason = 'cobré mal' and void_requested_by = :'bar'::uuid from bar_sales where client_ref = 'b0000000-0000-0000-0000-000000000001'), 'la venta queda deshecha con motivo y quién lo pidió');
-- La encargada no retira de su propia caja.
set role authenticated;
select pg_temp.as_user(:'lead');
select bar_shift_open(:'ev', 'Barra L', 0, gen_random_uuid()) as sl \gset
select pg_temp.check(pg_temp.err(format('select bar_withdraw(%L, %L, 1000, gen_random_uuid())', :'ev', :'sl'::jsonb->>'id')) like 'No podés retirar de tu propia caja%', 'no se retira de la propia caja');
select bar_shift_close(:'ev', 0);
-- Cierre del barman: fondo 20.000, efectivo 0 (la venta de 20.000 se deshizo), retiro 15.000 → esperado 5.000.
select pg_temp.as_user(:'bar');
select bar_shift_close(:'ev', 4000, 'faltó vuelto') as cl \gset
select pg_temp.check((:'cl'::jsonb->>'esperado')::int = 5000 and (:'cl'::jsonb->>'diferencia')::int = -1000, 'cierre a ciegas: esperado 5.000, contado 4.000, falta 1.000');
select pg_temp.check((bar_shift_close(:'ev', 99999)->>'repetido') = 'true', 'cerrar de nuevo devuelve lo mismo, no se vuelve a contar');
select pg_temp.check(pg_temp.err(format($q$select bar_charge_v2(%L, null, '[{"product_id":"f0000000-0000-0000-0000-0000000000c1","quantity":1}]', 'efectivo', 'Barra A', gen_random_uuid())$q$, :'ev')) like 'Abrí tu caja%', 'con la caja cerrada no se cobra');
reset role;
select pg_temp.check(pg_temp.err(format('update bar_shifts set counted_cash = 5000 where id = %L', :'s1'::jsonb->>'id')) like 'Una caja cerrada no se puede modificar%', 'una caja cerrada no se modifica');
select pg_temp.check(pg_temp.err(format('update bar_shifts set opening_float = 0 where id = %L', :'s1'::jsonb->>'id')) like 'El fondo%', 'el fondo no se cambia');
select pg_temp.check(pg_temp.err(format('delete from bar_shifts where id = %L', :'s1'::jsonb->>'id')) like 'Las cajas no se borran%', 'las cajas no se borran');
-- Dueño: ve todo, anota una revisión y marca encargados.
set role authenticated;
select pg_temp.as_user(:'owner');
select bar_control(:'ev') as ctl \gset
select pg_temp.check((select (c->>'diferencia')::int from jsonb_array_elements(:'ctl'::jsonb->'cajas') c where c->>'id' = :'s1'::jsonb->>'id') = -1000, 'el dueño ve la diferencia de esa caja');
select pg_temp.check((select (c->>'anuladas')::int from jsonb_array_elements(:'ctl'::jsonb->'cajas') c where c->>'id' = :'s1'::jsonb->>'id') = 2, 'y cuántas ventas anuló');
select bar_shift_review((:'s1'::jsonb->>'id')::uuid, 'Se le dio vuelto de más a un VIP');
select pg_temp.check((select review_note from bar_shifts where id = (:'s1'::jsonb->>'id')::uuid) = 'Se le dio vuelto de más a un VIP', 'queda la nota del dueño');
select set_bar_lead(:'ev', :'bar2', true);
select pg_temp.check((select bar_lead from event_roles where user_id = :'bar2' and event_id = :'ev' and role = 'barra'), 'el dueño marca encargados');
select pg_temp.check(pg_temp.err(format('select set_bar_lead(%L, %L, true)', :'ev', :'owner')) like 'Esa persona no tiene el acceso de Barra%', 'solo con rol Barra');
select pg_temp.as_user(:'lead');
select pg_temp.check(pg_temp.err(format('select set_bar_lead(%L, %L, false)', :'ev', :'bar2')) like 'Sin permiso%', 'un encargado no marca encargados');
reset role;
rollback;
\echo 'OK: control de barra (cajas, cierre a ciegas, retiros y anulaciones)'
\ir _viejas_cerrar.sql
