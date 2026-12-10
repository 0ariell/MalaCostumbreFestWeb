-- F7.3: estado de cada celular de puerta y barra (batería, señal, todo subido, lista bajada) y quién lo ve.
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
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f8', 'puerta-cel@mail.com') on conflict do nothing;
insert into event_roles (user_id, event_id, role, active) values ('00000000-0000-0000-0000-0000000000f8', :'ev', 'puerta', true) on conflict do nothing;
select (extract(epoch from now() - interval '2 hours') * 1000)::bigint as list_ms \gset

\echo 'CEL1. La puerta reporta su estado completo'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f8');
select report_event_device(:'ev', 'cel-f73', 'puerta', 'Puerta 2', 3, false,
  jsonb_build_object('battery', 18.6, 'charging', false, 'net', '4g', 'list_at', :list_ms));
reset role;
select pg_temp.check(battery = 19 and charging = false and net = '4g' and pending = 3 and synced_at is null
  and abs(extract(epoch from list_at) * 1000 - :list_ms) < 1000, 'guarda batería, señal y lista; con pendientes no está "todo subido"')
  from private.event_devices where device = 'cel-f73';

\echo 'CEL2. Con la cola vacía queda "todo subido"; sin estado no borra la lista'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f8');
select report_event_device(:'ev', 'cel-f73', 'puerta', 'Puerta 2', 0);
reset role;
select pg_temp.check(synced_at > now() - interval '1 minute' and list_at is not null and battery is null, 'todo subido; lista conservada')
  from private.event_devices where device = 'cel-f73';
select synced_at as s1 from private.event_devices where device = 'cel-f73' \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f8');
select report_event_device(:'ev', 'cel-f73', 'puerta', 'Puerta 2', 5);
reset role;
select pg_temp.check(synced_at = :'s1'::timestamptz and pending = 5, 'con pendientes otra vez, "todo subido" queda en la última vez')
  from private.event_devices where device = 'cel-f73';

\echo 'CEL3. Datos raros no rompen el reporte ni se guardan'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f8');
select report_event_device(:'ev', 'cel-f73', 'puerta', 'Puerta 2', 5, false,
  jsonb_build_object('battery', 140, 'charging', 'si', 'net', '<script>', 'list_at', 99999999999999));
select report_event_device(:'ev', 'cel-f73b', 'puerta', 'Puerta 2', 0, false, '"texto"'::jsonb);
reset role;
select pg_temp.check(battery is null and charging is null and net is null and list_at is not null, 'valores inválidos: vacíos; lista conservada')
  from private.event_devices where device = 'cel-f73';

\echo 'CEL4. Permisos: la puerta no reporta como barra ni ve el tablero; el dueño sí; anónimo nada'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f8');
select pg_temp.check(pg_temp.err(format('select report_event_device(%L, %L, %L, %L, 0)', :'ev', 'cel-f73', 'barra', 'Barra')) like 'Sin permiso%', 'puerta no reporta barra');
select pg_temp.check(pg_temp.err(format('select owner_event_devices(%L)', :'ev')) like 'Sin permiso%', 'puerta no ve el tablero');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check(exists (select 1 from owner_event_devices(:'ev') d where d.device = 'cel-f73' and d.pending = 5
  and d.synced_at is not null and d.list_at is not null and d.operator_name is not null), 'el dueño ve el estado');
reset role;
set role anon;
select pg_temp.check(pg_temp.err(format('select owner_event_devices(%L)', :'ev')) like '%permission denied%', 'anónimo no ve el tablero');
select pg_temp.check(pg_temp.err(format('select report_event_device(%L, %L, %L, %L, 0)', :'ev', 'x', 'puerta', 'P')) like '%permission denied%', 'anónimo no reporta');
reset role;

\echo 'OK: estado de celulares'
