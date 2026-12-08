\ir _viejas_abrir.sql
-- Pruebas de puerta.sql
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated;

\echo '46. Lista de la puerta para trabajar sin señal'
select count(*) as n from tickets where event_id = :'ev' \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check((select count(*) from door_list(:'ev')) = 0, 'un cliente no baja la lista');
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.check((select count(*) from door_list(:'ev')) = :n, 'la puerta baja todas las entradas');
select pg_temp.check((select bool_and(verify_key ~ '^[0-9a-f]{64}$' and type_name is not null) from door_list(:'ev')), 'con clave de verificación y tipo');
select pg_temp.check(exists (select 1 from door_list(:'ev') where blocked), 'marca los bloqueados');
reset role;

\echo '47. Subir ingresos hechos sin señal'
update events set capacity = 400 where id = :'ev';
update batches set quota = quota + 10 where ticket_type_id = '70000000-0000-0000-0000-000000000002';
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":3}]', '{"name":"Puerta Prueba","dni":"40999888","email":"puerta@mail.com"}') as o \gset
select confirm_mp_payment(:'o', 'MP-777', 'approved', (select total from orders where id = :'o'), 'ARS');
select (array_agg(id order by id))[1] as a, (array_agg(id order by id))[2] as b from tickets where order_id = :'o' \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select door_sync(jsonb_build_array(jsonb_build_object('ticket_id', :'a', 'at', '2026-11-21T03:10:00Z')), 'Puerta 1', 'cel-1') as r1 \gset
select pg_temp.check((:'r1'::jsonb->>'ok')::int = 1, 'sube el ingreso');
reset role;
select pg_temp.check((select offline and gate = 'Puerta 1' from checkins where ticket_id = :'a' order by at desc limit 1), 'queda marcado sin señal y con la puerta');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select door_sync(jsonb_build_array(jsonb_build_object('ticket_id', :'a', 'at', '2026-11-21T03:10:00Z')), 'Puerta 1', 'cel-1') as r2 \gset
select pg_temp.check((:'r2'::jsonb->>'ok')::int = 1 and jsonb_array_length(:'r2'::jsonb->'conflicts') = 0, 'reintentar no duplica');
select door_sync(jsonb_build_array(jsonb_build_object('ticket_id', :'a', 'at', '2026-11-21T03:12:00Z'), jsonb_build_object('ticket_id', :'b', 'at', '2026-11-21T03:12:00Z')), 'Puerta 2', 'cel-2') as r3 \gset
select pg_temp.check((:'r3'::jsonb->>'ok')::int = 1 and :'r3'::jsonb->'conflicts'->0->>'reason' = 'usada', 'la misma entrada por otra puerta: aviso de duplicado');
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err(format('select door_sync(%L::jsonb, %L, %L)', jsonb_build_array(jsonb_build_object('ticket_id', :'b', 'at', now())), 'x', 'y')) like '%Sin permiso%', 'un cliente no puede subir ingresos');
reset role;
\echo 'OK: puerta'
\echo '48. Ingreso manual por DNI'
select id as c from tickets where order_id = :'o' and status = 'valida' limit 1 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err(format('select door_admit(%L, %L, %L)', :'c', 'x', 'y')) like '%Sin permiso%', 'un cliente no da ingresos');
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.check((door_admit(:'c', 'Puerta 1', 'cel-1')->>'ok')::boolean, 'la puerta da ingreso manual');
select pg_temp.check(door_admit(:'c', 'Puerta 1', 'cel-1')->>'reason' = 'usada', 'dos veces no');
reset role;
\echo 'OK: ingreso manual'
\ir _viejas_cerrar.sql
