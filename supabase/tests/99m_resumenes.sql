-- Resúmenes de Transacciones y Escaneos: cuentan bien y solo los ve el dueño.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set bar '00000000-0000-0000-0000-000000000006'
\set c2 '00000000-0000-0000-0000-0000000000f2'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.token(p uuid) returns text language sql security definer set search_path = public, extensions as $$
  select 'MC1.' || p || '.S.' || left(encode(extensions.hmac(p::text || '.S', private.qr_key(s.secret), 'sha256'), 'hex'), 12)
    from ticket_secrets s where s.ticket_id = p;
$$;
grant all on all tables in schema pg_temp to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into event_roles (user_id, event_id, role, active) values (:'door', :'ev', 'puerta', true), (:'bar', :'ev', 'barra', true)
  on conflict (user_id, event_id, role) do update set active = true;
insert into auth.users (id, email) values (:'c2', 'resumen@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'c2', 'Beto Resumen', 'resumen@mail.com') on conflict (id) do nothing;
update events set status = 'en_venta', capacity = 100000, starts_at = now() + interval '30 days', settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable)
  values (:'ev', 'Entrada resumen', 'general', '', 1, 0, 10, 'comun', true, true) returning id as tt \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sort_order) values (:'tt', 'T', 10000, 500, 100, 1);
select create_order_for(:'c2', :'ev', format('[{"ticket_type_id":"%s","quantity":2}]', :'tt')::jsonb, '{"name":"Beto Resumen","dni":"31222333","email":"resumen@mail.com"}') as o \gset
select confirm_mp_payment(:'o', 'MP-RES-1', 'approved', (select total from orders where id = :'o'), 'ARS');
select total as tot from orders where id = :'o' \gset
select id as tk from tickets where order_id = :'o' order by id limit 1 \gset
insert into bar_products (event_id, name, category, price, active) values (:'ev', 'Fernet resumen', 'tragos', 4000, true) returning id as pr \gset
insert into bar_sales (event_id, station, items, total, from_wallet, paid_extra, extra_method, at, by)
  values (:'ev', 'Barra resumen', jsonb_build_array(jsonb_build_object('product_id', :'pr', 'quantity', 2, 'unit_price', 4000)), 8000, 3000, 5000, 'efectivo', now() - interval '10 minutes', :'bar'),
         (:'ev', 'Barra resumen', jsonb_build_array(jsonb_build_object('product_id', :'pr', 'quantity', 1, 'unit_price', 4000)), 4000, 0, 4000, 'qr_mp', now() - interval '5 minutes', :'bar');
insert into bar_sales (event_id, station, items, total, from_wallet, paid_extra, extra_method, at, by, voided_at, void_reason)
  values (:'ev', 'Barra resumen', jsonb_build_array(jsonb_build_object('product_id', :'pr', 'quantity', 1, 'unit_price', 4000)), 4000, 0, 4000, 'efectivo', now() - interval '4 minutes', :'bar', now(), 'error');

\echo '99m. Resúmenes de transacciones y escaneos'
set role authenticated;
select pg_temp.as_user(:'door');
select pass_check(pg_temp.token(:'tk'), 'Puerta resumen', 'cel-r') as r1 \gset
-- Si el QR es del grupo, la puerta elige cuántos entran (uno); si es de una persona, ya entró.
select case when coalesce((:'r1'::jsonb->>'group')::boolean, false) then pass_admit((:'r1'::jsonb->>'pass_id')::uuid, 1, 'Puerta resumen', 'cel-r') end as r2 \gset
select pass_check('MC1.' || :'tk' || '.S.000000000000', 'Puerta resumen', 'cel-r') as r3 \gset
select pg_temp.check(pg_temp.err(format('select transactions_summary(%L, %L)', :'ev', 'barra')) like 'Sin permiso%', 'la puerta no ve la plata');
select pg_temp.check(pg_temp.err(format('select qr_scans_summary(%L)', :'ev')) like 'Sin permiso%', 'la puerta no ve el resumen de escaneos');

select pg_temp.as_user(:'owner');
select transactions_summary(:'ev', 'entradas', now() - interval '1 hour', null, 'hora') as te \gset
select coalesce(sum(total), 0) as bruto, count(*) as compras, coalesce(sum(fees), 0) as cargos from orders where event_id = :'ev' and status = 'pagada' and coalesce(paid_at, created_at) >= now() - interval '1 hour' \gset
select pg_temp.check((:'te'::jsonb->>'bruto')::int = :bruto and (:'te'::jsonb->>'cantidad')::int = :compras and (:'te'::jsonb->>'cargos')::int = :cargos and :cargos >= 1000, 'entradas: bruto, compras y cargo de servicio');
select pg_temp.check((select (x->>'cantidad')::int = 2 and (x->>'monto')::int = 20000 from jsonb_array_elements(:'te'::jsonb->'por_tipo') x where x->>'nombre' = 'Entrada resumen'), 'entradas por tipo');
select pg_temp.check((select sum((x->>'monto')::int) = :bruto from jsonb_array_elements(:'te'::jsonb->'serie') x), 'la serie suma lo mismo que el bruto');
select pg_temp.check((:'te'::jsonb->'conciliacion'->>'total')::int = :bruto, 'la conciliación coincide con la lista');

select transactions_summary(:'ev', 'barra', now() - interval '1 hour', null, '15min') as tb \gset
select pg_temp.check((:'tb'::jsonb->>'bruto')::int >= 12000 and (:'tb'::jsonb->>'cantidad_devuelta')::int >= 1, 'barra: bruto sin la anulada y la anulada aparte');
select pg_temp.check((select (x->>'cantidad')::int = 3 and (x->>'monto')::int = 12000 from jsonb_array_elements(:'tb'::jsonb->'por_producto') x where x->>'nombre' = 'Fernet resumen'), 'barra: por producto, sin la anulada');
select pg_temp.check((select (x->>'monto')::int >= 3000 from jsonb_array_elements(:'tb'::jsonb->'medios') x where x->>'id' = 'saldo')
  and (select (x->>'monto')::int >= 4000 from jsonb_array_elements(:'tb'::jsonb->'medios') x where x->>'id' = 'transferencia'), 'barra: medios separados (saldo y transferencia)');
select pg_temp.check((select sum((x->>'monto')::int) from jsonb_array_elements(:'tb'::jsonb->'por_barra') x) = (:'tb'::jsonb->>'bruto')::int, 'barra: por barra suma el bruto');

select qr_scans_summary(:'ev', now() - interval '1 hour', null, '15min') as qs \gset
select pg_temp.check((:'qs'::jsonb->>'adentro')::int >= 1 and (:'qs'::jsonb->>'vendidas')::int >= 2, 'asistencia: adentro y vendidas');
select pg_temp.check((select (x->>'adentro')::int = 1 and (x->>'vendidas')::int = 2 from jsonb_array_elements(:'qs'::jsonb->'por_tipo') x where x->>'nombre' = 'Entrada resumen'), 'asistencia por tipo');
select pg_temp.check((select (x->>'entraron')::int = 1 and (x->>'rechazos')::int = 1 from jsonb_array_elements(:'qs'::jsonb->'por_puesto') x where x->>'nombre' = 'Puerta resumen'), 'por puerta: del grupo entró una y se rechazó un QR trucho');
select pg_temp.check((:'qs'::jsonb->'motivos'->>'firma_invalida')::int >= 1 and (:'qs'::jsonb->>'ultimos_15')::int >= 1, 'motivos y ritmo de los últimos 15 minutos');
reset role;
\echo 'OK: resúmenes de transacciones y escaneos'
rollback;
