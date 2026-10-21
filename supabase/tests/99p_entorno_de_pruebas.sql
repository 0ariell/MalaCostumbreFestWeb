-- Entorno de pruebas: fiesta de prueba aislada de la real.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set c4 '00000000-0000-0000-0000-0000000000f4'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.token(p uuid) returns text language sql security definer set search_path = public, extensions as $$
  select 'MC1.' || p || '.S.' || left(encode(extensions.hmac(p::text || '.S', private.qr_key(s.secret), 'sha256'), 'hex'), 12)
    from ticket_secrets s where s.ticket_id = p;
$$;
create or replace function pg_temp.header(p text) returns void language sql as $$ select set_config('request.headers', coalesce(p, ''), false) $$;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into event_roles (user_id, event_id, role, active) values (:'door', :'ev', 'puerta', true) on conflict (user_id, event_id, role) do update set active = true;
insert into auth.users (id, email) values (:'c4', 'sandbox@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'c4', 'Sole Prueba', 'sandbox@mail.com') on conflict (id) do nothing;
update events set status = 'en_venta', capacity = 100000, settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000},"site_gate_enabled":true}'::jsonb where id = :'ev';
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'Entrada real', 'general', '', 1, 0, 10, 'comun', true, true, 1) returning id as treal \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sold, sort_order) values (:'treal', 'T', 10000, 0, 100, 7, 1);

\echo '99p. Entorno de pruebas'
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check(pg_temp.err(format('select sandbox_reset(%L)', :'ev')) like 'Solo un dueño%', 'solo un dueño arma la prueba');
select pg_temp.as_user(:'owner');
select sandbox_reset(:'ev') as sb \gset
select pg_temp.check(sandbox_current() = :'sb', 'la prueba abierta es la nueva');
reset role;
select pg_temp.check((select is_sandbox and status = 'en_venta' and not (settings ? 'site_gate_enabled') from events where id = :'sb'), 'fiesta de prueba abierta, a la venta y sin cuenta regresiva');
select pg_temp.check((select b.sold = 0 and b.price = 10000 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'sb' and t.name = 'Entrada real'), 'catálogo copiado con cupos en cero');
select pg_temp.check((select sold = 7 from batches where ticket_type_id = :'treal'), 'la fiesta real no se toca');
select pg_temp.check(exists (select 1 from event_roles where event_id = :'sb' and user_id = :'owner' and role = 'owner'), 'el dueño es dueño de la prueba');
select id as tsb from ticket_types where event_id = :'sb' and name = 'Entrada real' \gset

-- Compra en la prueba con Mercado Pago simulado: entradas emitidas y el mail no sale.
select create_order_for(:'c4', :'sb', format('[{"ticket_type_id":"%s","quantity":1}]', :'tsb')::jsonb, '{"name":"Sole Prueba","dni":"30555666","email":"sandbox@mail.com"}') as o \gset
set role authenticated;
select pg_temp.as_user(:'c4');
select sandbox_simulate_payment(:'o', true);
reset role;
select pg_temp.check((select status = 'pagada' from orders where id = :'o'), 'pago simulado aprobado');
select pg_temp.check((select count(*) > 0 and bool_and(status = 'omitido') from mail_outbox where order_id = :'o'), 'el mail de la prueba no sale');
select id as tk from tickets where order_id = :'o' limit 1 \gset

-- Simular a Mercado Pago solo en la prueba.
select create_order_for(:'c4', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'treal')::jsonb, '{"name":"Sole Prueba","dni":"30555666","email":"sandbox@mail.com"}') as oreal \gset
set role authenticated;
select pg_temp.as_user(:'c4');
select pg_temp.check(pg_temp.err(format('select sandbox_simulate_payment(%L, true)', :'oreal')) like 'Solo se simulan%', 'en la real no se simula');
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select sandbox_mark_paid(%L)', :'oreal')) like 'Solo en la fiesta de prueba%', 'en la real no se da por pagada');
reset role;

-- Dar por pagada una pendiente de la prueba.
select create_order_for(:'c4', :'sb', format('[{"ticket_type_id":"%s","quantity":1}]', :'tsb')::jsonb, '{"name":"Sole Prueba","dni":"30555666","email":"sandbox@mail.com"}') as o2 \gset
set role authenticated;
select pg_temp.as_user(:'owner');
select sandbox_mark_paid(:'o2');
select pg_temp.check((sandbox_overview(:'sb')->'pendientes') = '[]'::jsonb, 'no quedan pendientes');
reset role;
select pg_temp.check((select status = 'pagada' from orders where id = :'o2'), 'dada por pagada');

-- Puerta: un QR de prueba no pasa en la real y uno real no pasa en la prueba.
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.header('');
select pg_temp.check((pass_check(pg_temp.token(:'tk'), 'P', 'cel'))->>'reason' = 'otra_fiesta', 'QR de prueba en la puerta real: no pasa');
select pg_temp.header(format('{"x-mc-evento":"%s"}', :'sb'));
select pg_temp.check((pass_check(pg_temp.token(:'tk'), 'P', 'cel'))->>'ok' = 'true', 'QR de prueba en la puerta de prueba: pasa');
reset role;
select create_order_for(:'c4', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'treal')::jsonb, '{"name":"Sole Prueba","dni":"30555666","email":"sandbox@mail.com"}') as oreal2 \gset
select confirm_payment(:'oreal2', 'MP-REAL-1', true);
select id as tkreal from tickets where order_id = :'oreal2' limit 1 \gset
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check((pass_check(pg_temp.token(:'tkreal'), 'P', 'cel'))->>'reason' = 'otra_fiesta', 'QR real en la puerta de prueba: no pasa');
select pg_temp.check((bar_lookup_v2(pg_temp.token(:'tkreal')))->>'reason' = 'otra_fiesta', 'QR real en la barra de prueba: no pasa');
select pg_temp.header('');
reset role;
select pg_temp.check((select used_at is null from tickets where id = :'tkreal'), 'la entrada real no quedó usada');

-- Mercado Pago real y conciliación: nunca en la prueba.
select pg_temp.check(pg_temp.err(format($q$insert into mp_payments (id, event_id, status, amount) values ('X1', %L, 'approved', 1)$q$, :'sb')) like '%no se usan pagos reales%', 'no entra un pago real en la prueba');
select pg_temp.check(not (recon_worker_events() @> to_jsonb(array[:'sb'])), 'la prueba no se concilia');

-- QR uno por uno para probar el escáner: solo en la prueba y con la misma firma que el QR real.
set role authenticated;
select pg_temp.as_user(:'owner');
select sandbox_qr_list(:'sb') as qrs \gset
select pg_temp.check(pg_temp.err(format('select sandbox_qr_list(%L)', :'ev')) like 'Sin permiso%', 'la clave de la fiesta real no sale');
select pg_temp.as_user(:'c4');
select pg_temp.check(pg_temp.err(format('select sandbox_qr_list(%L)', :'sb')) like 'Sin permiso%', 'solo dueños ven los QR');
reset role;
select pg_temp.check(exists (select 1 from jsonb_array_elements(:'qrs'::jsonb) q where q->>'id' = :'tk'
  and 'MC1.' || (q->>'id') || '.S.' || left(encode(extensions.hmac((q->>'id') || '.S', q->>'clave', 'sha256'), 'hex'), 12) = pg_temp.token(:'tk')), 'el QR de la lista es el mismo que el del comprador');

-- Reiniciar: cierra la anterior y abre otra limpia.
set role authenticated;
select pg_temp.as_user(:'owner');
select sandbox_reset(:'ev') as sb2 \gset
reset role;
select pg_temp.check((select sandbox_closed_at is not null from events where id = :'sb') and sandbox_current() = :'sb2', 'reiniciar abre una nueva');
\echo 'OK: entorno de pruebas'
rollback;
