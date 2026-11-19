-- Barra y puerta por fecha: crear una fecha sin barra no copia la carta y queda marcada; my_events lo informa.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '99y. Barra y puerta por fecha'
begin;
update events set status = 'en_venta', starts_at = now() + interval '2 days' where id = :'ev';
insert into bar_products (event_id, name, category, price, active) values (:'ev', 'Fernet prueba', 'Tragos', 5000, true);
set role authenticated;
select pg_temp.as_user(:'owner');
select owner_create_event(:'ev', '{"starts_at":"2030-11-27T02:00:00Z","bar_enabled":false,"door_enabled":true}') as sinbarra \gset
select owner_create_event(:'ev', '{"starts_at":"2030-12-04T02:00:00Z"}') as conbarra \gset
select my_events() as mine \gset
reset role;
select pg_temp.check((select settings->>'bar_enabled' = 'false' and settings->>'door_enabled' = 'true' from events where id = :'sinbarra'), 'queda marcada sin barra y con puerta');
select pg_temp.check(not exists (select 1 from bar_products where event_id = :'sinbarra'), 'sin barra no se copia la carta');
select pg_temp.check((select settings->>'bar_enabled' = 'true' from events where id = :'conbarra'), 'sin decir nada, con barra');
select pg_temp.check(exists (select 1 from bar_products where event_id = :'conbarra'), 'con barra se copia la carta');
select pg_temp.check((select (x->>'bar')::boolean = false and (x->>'door')::boolean from jsonb_array_elements(:'mine'::jsonb) x where x->>'id' = :'sinbarra'), 'my_events dice que no hay barra');
select pg_temp.check((select (x->>'bar')::boolean from jsonb_array_elements(:'mine'::jsonb) x where x->>'id' = :'ev'), 'una fecha vieja sin dato tiene barra');
rollback;
\echo '   OK'

\echo '99y-2. Crear fecha sin reactivar bajas ni arrastrar horarios de tandas'
begin;
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set r1 '00000000-0000-0000-0000-0000000000b1'
\set aa 'e0000000-0000-0000-0000-0000000000aa'
update events set status = 'en_venta', starts_at = now() + interval '2 days' where id = :'ev';
insert into auth.users (id, email) values (:'r1', 'baja@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'r1', 'Pública Baja', 'baja@mail.com') on conflict (id) do nothing;
insert into events (id, name, starts_at, venue, capacity, status) values (:'aa', 'Otra', now() + interval '9 days', 'X', 100, 'en_venta');
-- La pública entra al equipo (queda en las dos fechas).
insert into event_roles (user_id, event_id, role, active) values (:'r1', :'ev', 'rrpp', true);
select pg_temp.check((select active from event_roles where user_id = :'r1' and event_id = :'aa' and role = 'rrpp'), 'el alta se comparte');
-- La fecha de origen termina; después se da de baja a la pública (la de origen queda vieja, con la pública activa).
update events set starts_at = now() - interval '3 days', status = 'finalizado' where id = :'ev';
update event_roles set active = false where user_id = :'r1' and event_id = :'aa' and role = 'rrpp';
select pg_temp.check((select active from event_roles where user_id = :'r1' and event_id = :'ev' and role = 'rrpp'), 'la fecha terminada quedó vieja');
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'Con horario', 'general', '', 1, 0, 10, 'comun', true, true, 1) returning id as th \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sold, sort_order, closes_at) values (:'th', 'Preventa', 1000, 0, 10, 0, 1, now() - interval '4 days');
set role authenticated;
select pg_temp.as_user(:'owner');
select owner_create_event(:'ev', format('{"starts_at":"%s"}', now() + interval '16 days')::jsonb) as nueva \gset
reset role;
select pg_temp.check((select not active from event_roles where user_id = :'r1' and event_id = :'aa' and role = 'rrpp'), 'crear una fecha no reactiva a una pública dada de baja');
select pg_temp.check((select not active from event_roles where user_id = :'r1' and event_id = :'nueva' and role = 'rrpp'), 'la fecha nueva toma el equipo vigente (dada de baja)');
select pg_temp.check((select b.closes_at > now() + interval '14 days' from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'nueva' and t.name = 'Con horario'), 'el cierre de la tanda se corre a la fecha nueva');
-- Después de crear, el equipo se sigue compartiendo.
update event_roles set active = true where user_id = :'r1' and event_id = :'nueva' and role = 'rrpp';
select pg_temp.check((select active from event_roles where user_id = :'r1' and event_id = :'aa' and role = 'rrpp'), 'después se sigue compartiendo');
rollback;
\echo '   OK'
