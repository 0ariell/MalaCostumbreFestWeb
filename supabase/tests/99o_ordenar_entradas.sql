-- Ordenar entradas: el dueño elige el orden; nadie más.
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
insert into event_roles (user_id, event_id, role, active) values (:'door', :'ev', 'puerta', true) on conflict (user_id, event_id, role) do update set active = true;
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'Orden A', 'general', '', 1, 0, 1, 'comun', true, true, 1) returning id as a \gset
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'Orden B', 'general', '', 1, 0, 1, 'comun', true, true, 2) returning id as b \gset

\echo '99o. Ordenar entradas'
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check(pg_temp.err(format('select reorder_ticket_types(%L, array[%L, %L]::uuid[])', :'ev', :'b', :'a')) like 'Sin permiso%', 'solo el dueño ordena');
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select reorder_ticket_types(%L, array[%L, %L]::uuid[])', :'ev', :'a', :'a')) like '%repetida%', 'sin repetidas');
select pg_temp.check(pg_temp.err(format('select reorder_ticket_types(%L, array[%L, %L]::uuid[])', :'ev', :'a', gen_random_uuid())) like '%no es de este evento%', 'solo entradas del evento');
select reorder_ticket_types(:'ev', array[:'b', :'a']::uuid[]);
reset role;
select pg_temp.check((select sort_order from ticket_types where id = :'b') < (select sort_order from ticket_types where id = :'a'), 'B quedó antes que A');
select pg_temp.check((select detail->'orden' = '["Orden B", "Orden A"]'::jsonb from audit_log where action = 'entradas.orden' order by at desc limit 1), 'el orden queda en la auditoría');
\echo 'OK: ordenar entradas'
rollback;
