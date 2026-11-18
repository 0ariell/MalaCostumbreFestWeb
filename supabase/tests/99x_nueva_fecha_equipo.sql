-- Crear una fecha nueva copiando la anterior, y equipo de públicas compartido entre fechas.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set r1 '00000000-0000-0000-0000-0000000000a1'
\set r2 '00000000-0000-0000-0000-0000000000a2'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '99x. Nueva fecha y equipo compartido'
begin;
update events set status = 'en_venta', starts_at = now() + interval '2 days', settings = settings || '{"site_gate_enabled":true,"transfer_alias":"mala.mp"}'::jsonb where id = :'ev';
insert into auth.users (id, email) values (:'r1', 'pu1@mail.com'), (:'r2', 'pu2@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'r1', 'Pública Uno', 'pu1@mail.com'), (:'r2', 'Pública Dos', 'pu2@mail.com') on conflict (id) do nothing;
insert into event_roles (user_id, event_id, role, active) values (:'r1', :'ev', 'rrpp', true), (:'door', :'ev', 'puerta', true)
  on conflict (user_id, event_id, role) do update set active = true;
insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell) values (:'r1', :'ev', 'PUNO', 'puno', 3, 0, true)
  on conflict (user_id, event_id) do update set code = 'PUNO', slug = 'puno';
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'Gral copia', 'general', '', 1, 0, 10, 'comun', true, true, 1) returning id as t1 \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sold, sort_order) values (:'t1', 'T', 7000, 0, 100, 40, 1);

set role authenticated;
select pg_temp.as_user(:'r1');
select pg_temp.check(pg_temp.err(format('select owner_create_event(%L, %L)', :'ev', '{"starts_at":"2030-11-27T02:00:00Z"}')) like 'Solo un dueño%', 'una pública no crea fechas');
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select owner_create_event(%L, %L)', :'ev', '{"starts_at":"2001-01-01T02:00:00Z"}')) like 'La fecha ya pasó%', 'no se crea en el pasado');
select owner_create_event(:'ev', '{"name":"Mala Costumbre","starts_at":"2030-11-27T02:00:00Z","venue":"Otro lugar","cover":"https://x.supabase.co/storage/v1/object/public/portadas/a.jpg"}') as ev2 \gset
reset role;
select pg_temp.check((select status = 'borrador' and venue = 'Otro lugar' and not is_sandbox and settings->>'cover' like 'https://%'
  and settings->>'transfer_alias' = 'mala.mp' and not (settings ? 'site_gate_enabled') from events where id = :'ev2'), 'nace en borrador, con sus datos y la configuración de cobro');
select pg_temp.check((select b.sold = 0 and b.quota = 100 and b.price = 7000 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'ev2' and t.name = 'Gral copia'), 'entradas copiadas sin ventas');
select pg_temp.check((select sold = 40 from batches where ticket_type_id = :'t1'), 'la fecha de origen no se toca');
select pg_temp.check(exists (select 1 from event_roles where event_id = :'ev2' and user_id = :'r1' and role = 'rrpp' and active), 'la pública está en la fecha nueva');
select pg_temp.check(exists (select 1 from event_roles where event_id = :'ev2' and user_id = :'door' and role = 'puerta' and active), 'la puerta también');
select pg_temp.check((select code = 'PUNO' and slug = 'puno' from promoters where event_id = :'ev2' and user_id = :'r1'), 'con el mismo código y link');
select pg_temp.check(exists (select 1 from audit_log where action = 'evento.creado' and event_id = :'ev2'), 'queda en el historial');

-- Mis fechas: la pública ve las dos, sin números de venta; el dueño los ve.
set role authenticated;
select pg_temp.as_user(:'r1');
select my_events() as mine \gset
select pg_temp.check(jsonb_array_length(:'mine'::jsonb) >= 2, 'la pública ve sus fechas');
select pg_temp.check((select bool_and(x->'sold' = 'null'::jsonb) from jsonb_array_elements(:'mine'::jsonb) x), 'sin números de venta');
select pg_temp.as_user(:'owner');
select pg_temp.check((select (x->>'sold')::int = 0 from jsonb_array_elements(my_events()) x where x->>'id' = :'ev2'), 'el dueño ve las ventas de la nueva');
reset role;

-- Equipo compartido: alta, cambio de link y baja en una fecha se copian a la otra.
insert into event_roles (user_id, event_id, role, active) values (:'r2', :'ev2', 'rrpp', true);
insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell) values (:'r2', :'ev2', 'PDOS', 'pdos', 2, 0, true);
select pg_temp.check(exists (select 1 from event_roles where event_id = :'ev' and user_id = :'r2' and role = 'rrpp' and active), 'una pública nueva queda en todas las fechas');
select pg_temp.check(exists (select 1 from promoters where event_id = :'ev' and user_id = :'r2' and slug = 'pdos'), 'con su link');
update promoters set slug = 'pdos2' where event_id = :'ev' and user_id = :'r2';
select pg_temp.check((select slug = 'pdos2' from promoters where event_id = :'ev2' and user_id = :'r2'), 'cambiar el link cambia en todas');
update event_roles set active = false where event_id = :'ev2' and user_id = :'r1' and role = 'rrpp';
select pg_temp.check((select not active from event_roles where event_id = :'ev' and user_id = :'r1' and role = 'rrpp'), 'dar de baja vale para todas');
-- Una fecha que ya terminó no se toca.
update events set starts_at = now() - interval '3 days', status = 'finalizado' where id = :'ev';
update event_roles set active = true where event_id = :'ev2' and user_id = :'r1' and role = 'rrpp';
select pg_temp.check((select not active from event_roles where event_id = :'ev' and user_id = :'r1' and role = 'rrpp'), 'la fecha terminada queda como estaba');
-- La prueba no se mezcla.
select pg_temp.check(not exists (select 1 from event_roles r join events e on e.id = r.event_id where e.is_sandbox and r.user_id = :'r2'), 'nada pasa a la fiesta de prueba');
rollback;
\echo '   OK'
