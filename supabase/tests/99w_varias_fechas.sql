-- Varias fechas a la vez: el QR vale solo en su fiesta y los pagos de la misma cuenta de MP se reparten bien.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set ev2 'e0000000-0000-0000-0000-000000000027'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set f1 '00000000-0000-0000-0000-0000000000f1'
\set f2 '00000000-0000-0000-0000-0000000000f2'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.token(p uuid) returns text language sql security definer set search_path = public, extensions as $$
  select 'MC1.' || p || '.S.' || left(encode(extensions.hmac(p::text || '.S', private.qr_key(s.secret), 'sha256'), 'hex'), 12)
    from ticket_secrets s where s.ticket_id = p;
$$;
create or replace function pg_temp.header(p text) returns void language sql as $$ select set_config('request.headers', coalesce(p, ''), false) $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '99w. Varias fechas'
begin;
insert into auth.users (id, email) values (:'f1', 'ana@mail.com'), (:'f2', 'beto@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'f1', 'Ana Uno', 'ana@mail.com'), (:'f2', 'Beto Dos', 'beto@mail.com') on conflict (id) do nothing;
-- Fiesta 1: esta noche. Fiesta 2: dentro de una semana, con la misma configuración.
update events set status = 'en_venta', starts_at = now() + interval '2 hours', capacity = 100000,
  settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings)
  select :'ev2', 'Mala Costumbre 27', now() + interval '7 days', venue, address, capacity, doors_open, min_age, 'en_venta', settings from events where id = :'ev';
insert into event_roles (user_id, event_id, role, active) values (:'owner', :'ev2', 'owner', true), (:'door', :'ev', 'puerta', true), (:'door', :'ev2', 'puerta', true)
  on conflict (user_id, event_id, role) do update set active = true;
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'Gral 20', 'general', '', 1, 0, 10, 'comun', true, true, 1) returning id as t1 \gset
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev2', 'Gral 27', 'general', '', 1, 0, 10, 'comun', true, true, 1) returning id as t2 \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sold, sort_order) values (:'t1', 'T', 7000, 0, 100, 0, 1), (:'t2', 'T', 7000, 0, 100, 0, 1);

-- Una entrada para cada fecha.
select create_order_for(:'f1', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'t1')::jsonb, '{"name":"Ana Uno","dni":"30111222","email":"ana@mail.com"}') as o1 \gset
select confirm_payment(:'o1', 'MP-20', true);
select create_order_for(:'f1', :'ev2', format('[{"ticket_type_id":"%s","quantity":1}]', :'t2')::jsonb, '{"name":"Ana Uno","dni":"30111222","email":"ana@mail.com"}') as o2 \gset
select confirm_payment(:'o2', 'MP-27', true);
select id as tk20 from tickets where order_id = :'o1' limit 1 \gset
select id as tk27 from tickets where order_id = :'o2' limit 1 \gset

-- Puerta del 20 (la app dice en qué fiesta está).
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.header(format('{"x-mc-evento":"%s"}', :'ev'));
select pass_check(pg_temp.token(:'tk27'), 'P', 'cel') as r27 \gset
select pg_temp.check(:'r27'::jsonb->>'reason' = 'otra_fiesta', 'el QR del 27 no pasa en la puerta del 20');
select pg_temp.check((:'r27'::jsonb->>'fecha') is not null, 'dice de qué fecha es');
select pg_temp.check((bar_lookup_v2(pg_temp.token(:'tk27')))->>'reason' = 'otra_fiesta', 'ni en la barra del 20');
select pg_temp.check((pass_check(pg_temp.token(:'tk20'), 'P', 'cel'))->>'ok' = 'true', 'el del 20 pasa en el 20');
-- Puerta del 27: el del 20 no pasa.
select pg_temp.header(format('{"x-mc-evento":"%s"}', :'ev2'));
select pg_temp.check((pass_check(pg_temp.token(:'tk20'), 'P', 'cel'))->>'reason' = 'otra_fiesta', 'el del 20 no pasa en el 27');
-- App vieja sin encabezado: vale solo la fiesta de esta noche.
select pg_temp.header('');
select pg_temp.check((pass_check(pg_temp.token(:'tk27'), 'P', 'cel'))->>'reason' = 'otra_fiesta', 'sin encabezado, el del 27 no pasa esta noche');
reset role;
select pg_temp.check((select used_at is null from tickets where id = :'tk27'), 'la entrada del 27 quedó sin usar');

-- Transferencias: dos compras pendientes, una por fecha, el mismo DNI y monto en distintas fechas.
select create_order_for(:'f2', :'ev2', format('[{"ticket_type_id":"%s","quantity":1}]', :'t2')::jsonb, '{"name":"Beto Dos","dni":"30222333","email":"beto@mail.com"}') as p27 \gset
select set_order_transfer(:'p27');
select total as t from orders where id = :'p27' \gset
-- La transferencia entra mientras se concilia la fiesta del 20 (queda guardada ahí).
select recon_ingest(:'ev', format('[{"id":"MPX","status":"approved","amount":%s,"operation_type":"money_transfer","payment_type":"account_money","payment_method":"account_money","date_created":"%s","date_approved":"%s","detail":{"collector_id":"999","payer":{"id":"222","email":"otro@mail.com","identification":{"type":"CUIL","number":"20302223331"}}}}]', :'t', now(), now())::jsonb);
select pg_temp.check((select event_id = :'ev' from mp_payments where id = 'MPX'), 'el pago entró por la conciliación del 20');
select recon_finish(:'ev', 'auto', true, 1, now() - interval '3 days') as r \gset
select pg_temp.check((select status = 'pagada' from orders where id = :'p27'), 'igual confirma la compra del 27');
select pg_temp.check((select event_id = :'ev2' from mp_payments where id = 'MPX'), 'y el pago pasa a la fiesta del 27');
select pg_temp.check((select event_id = :'ev2' and payment_id = 'MPX' from recon_items where kind = 'orden' and ref_id = :'p27'), 'la conciliación queda en el 27');
select pg_temp.check(exists (select 1 from audit_log where action = 'transferencia.confirmada_sola' and entity_id = :'p27' and event_id = :'ev2'), 'el historial es del 27');
select recon_finish(:'ev2', 'auto', true, 1, now() - interval '3 days') as r2 \gset
select pg_temp.check((:'r2'::jsonb->>'transferencias_solas')::int = 0, 'no usa dos veces el mismo pago');

-- Un pago con tarjeta que trae el número de compra queda en su fiesta aunque lo traiga otra conciliación.
select recon_ingest(:'ev', format('[{"id":"MPC27","status":"approved","amount":%s,"external_reference":"%s","operation_type":"regular_payment","date_created":"%s"}]', :'t', :'o2', now())::jsonb);
select pg_temp.check((select event_id = :'ev2' from mp_payments where id = 'MPC27'), 'pago con tarjeta en la fiesta de su compra');
rollback;
\echo '   OK'
