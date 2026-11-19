-- Avisos al celular: cada compra pagada (también gratis) encola un aviso una sola vez, solo para los dueños.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set c1 '00000000-0000-0000-0000-0000000000c1'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '99z0. Avisos al celular'
begin;
update events set status = 'en_venta', capacity = 100000, starts_at = now() + interval '2 days', settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into auth.users (id, email) values (:'c1', 'compra@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'c1', 'Caro Compra', 'compra@mail.com') on conflict (id) do nothing;
insert into event_roles (user_id, event_id, role, active) values (:'door', :'ev', 'puerta', true) on conflict (user_id, event_id, role) do update set active = true;
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'GENERAL AVISO', 'general', '', 1, 0, 10, 'comun', true, true, 1) returning id as t1 \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sold, sort_order) values (:'t1', 'T', 15000, 0, 100, 0, 1);

-- Solo dueños anotan su celular.
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check(pg_temp.err($$select push_subscribe('https://push.example/1', 'p', 'a')$$) like 'Solo los dueños%', 'la puerta no recibe avisos');
select pg_temp.as_user(:'owner');
select push_subscribe('https://push.example/1', 'p', 'a', 'Chrome');
reset role;
select pg_temp.check((select count(*) = 1 from push_subscriptions where user_id = :'owner' and disabled_at is null), 'el dueño anotó su celular');

-- Una venta pagada: un aviso, con el texto armado.
select create_order_for(:'c1', :'ev', format('[{"ticket_type_id":"%s","quantity":2}]', :'t1')::jsonb, '{"name":"Caro Compra","dni":"30111999","email":"compra@mail.com"}') as o \gset
select pg_temp.check(not exists (select 1 from push_outbox where order_id = :'o'), 'pendiente: todavía no avisa');
select confirm_payment(:'o', 'MP-AVISO-1', true);
select pg_temp.check((select count(*) = 1 from push_outbox where order_id = :'o'), 'pagada: un aviso');
set role service_role;
select push_worker_batch() as batch \gset
reset role;
select pg_temp.check((select x->>'title' = '💸 Venta · $30.000' and x->>'body' like '2× GENERAL AVISO · Caro Compra%' and x->>'body' like '%· llevás % entradas' and jsonb_array_length(x->'subs') = 1
  from jsonb_array_elements(:'batch'::jsonb) x where x->>'tag' = 'mc-' || :'o'), 'texto y destinatarios del aviso');
-- Volver a marcar pagada no repite el aviso.
update orders set status = 'pagada' where id = :'o';
select pg_temp.check((select count(*) = 1 from push_outbox where order_id = :'o'), 'nunca dos avisos por la misma compra');
-- Enviado: sale de la cola.
select (x->>'id')::bigint as qid from jsonb_array_elements(:'batch'::jsonb) x where x->>'tag' = 'mc-' || :'o' \gset
set role service_role;
select push_worker_done(:qid, true);
select push_sub_result('https://push.example/1', false, true);
reset role;
select pg_temp.check((select sent_at is not null from push_outbox where id = :qid), 'enviado sale de la cola');
select pg_temp.check((select disabled_at is not null from push_subscriptions where endpoint = 'https://push.example/1'), 'un celular que ya no existe se apaga');

-- Prueba: va solo a mis celulares.
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err('select push_test()') like 'Primero activá%', 'sin celular activo no hay prueba');
select push_subscribe('https://push.example/2', 'p', 'a');
select push_test();
reset role;
select pg_temp.check(exists (select 1 from push_outbox where only_user = :'owner' and title like '💸 Venta%(prueba)' and body like '2× ENTRADA GENERAL%' and position(E'\n' in body) > 0 and event_id is not null), 'la prueba se encola igual a un aviso real');

-- Los datos de avisos no se ven desde afuera.
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err('select count(*) from push_subscriptions') like '%permission denied%', 'nadie lee la tabla directo');
select pg_temp.check(pg_temp.err('select push_keys_get()') like '%permission denied%', 'la clave privada no sale');
reset role;
rollback;
\echo '   OK'
