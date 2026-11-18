-- Escaneos de QR: cada lectura en puerta y barra queda anotada, válida o no, con los datos de la entrada.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set bar '00000000-0000-0000-0000-000000000006'
\set c1 '00000000-0000-0000-0000-0000000000f1'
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
insert into auth.users (id, email) values (:'c1', 'escaneo@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'c1', 'Ana Escaneo', 'escaneo@mail.com') on conflict (id) do nothing;
update events set status = 'en_venta', capacity = 100000, starts_at = now() + interval '30 days', settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable)
  values (:'ev', 'Entrada escaneo', 'general', '', 1, 5000, 10, 'comun', true, true) returning id as tt \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sort_order) values (:'tt', 'T', 10000, 0, 100, 1);
select create_order_for(:'c1', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'tt')::jsonb, '{"name":"Ana Escaneo","dni":"30999888","email":"escaneo@mail.com"}') as o \gset
select confirm_mp_payment(:'o', 'MP-ESC-1', 'approved', (select total from orders where id = :'o'), 'ARS');
select id as tk from tickets where order_id = :'o' \gset
select count(*) as before from qr_scans \gset

\echo '99k. Escaneos de QR en puerta y barra'
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_lookup_v2(pg_temp.token(:'tk')) as lk \gset
select pg_temp.as_user(:'door');
-- La app de la puerta siempre dice en qué fiesta está (varias fechas a la vez).
select set_config('request.headers', format('{"x-mc-evento":"%s"}', :'ev'), false);
select pass_check(pg_temp.token(:'tk'), 'Puerta 1', 'cel-1') as r1 \gset
select pass_check(pg_temp.token(:'tk'), 'Puerta 1', 'cel-1') as r2 \gset
select pass_check('cualquier cosa', 'Puerta 1', 'cel-1') as r3 \gset
select pass_check('MC1.' || :'tk' || '.S.000000000000', 'Puerta 2', 'cel-2') as r4 \gset
select set_config('request.headers', '', false);
reset role;
select pg_temp.check((:'lk'::jsonb->>'ok')::boolean and (:'r1'::jsonb->>'ok')::boolean and :'r2'::jsonb->>'reason' = 'usada', 'las respuestas no cambian');


select pg_temp.check((select count(*) from qr_scans) = :before + 4 + 1, 'se anotan los 5 escaneos');
select pg_temp.check((select place = 'barra' and action = 'consulta' and ok and holder_name = 'Ana Escaneo' and holder_dni = '30999888' and balance = 5000 and scanned_by = :'bar'
  from qr_scans where ticket_id = :'tk' and place = 'barra'), 'barra: nombre, DNI, saldo y quién');
select pg_temp.check((select ok and action = 'ingreso' and gate = 'Puerta 1' and ticket_type = 'Entrada escaneo' and fixed_qr from qr_scans where ticket_id = :'tk' and place = 'puerta' order by id limit 1), 'ingreso válido');
select pg_temp.check((select not ok and reason = 'usada' from qr_scans where ticket_id = :'tk' and place = 'puerta' order by id offset 1 limit 1), 'segunda lectura: ya usada');
select pg_temp.check((select not ok and reason = 'formato' and ticket_id is null and event_id = :'ev' and token_hint = 'cualquier co' from qr_scans order by id desc offset 1 limit 1), 'QR que no es nuestro: se anota en el evento de quien escanea');
select pg_temp.check((select not ok and reason = 'firma_invalida' and ticket_id = :'tk' and gate = 'Puerta 2' from qr_scans order by id desc limit 1), 'QR trucho de una entrada real');

-- Sin señal: el lote se anota una sola vez aunque se reintente.
update tickets set status = 'valida', used_at = null where id = :'tk';
set role authenticated;
select pg_temp.as_user(:'door');
select door_sync(jsonb_build_array(jsonb_build_object('ticket_id', :'tk', 'at', now() - interval '3 minutes')), 'Puerta 1', 'cel-1') as s1 \gset
reset role;
select used_at as used from tickets where id = :'tk' \gset
set role authenticated;
select door_sync(jsonb_build_array(jsonb_build_object('ticket_id', :'tk', 'at', :'used'::timestamptz)), 'Puerta 1', 'cel-1') as s2 \gset
reset role;
select pg_temp.check((:'s2'::jsonb->>'ok')::int = 1, 'el reintento se toma como hecho');
select pg_temp.check((select count(*) = 1 from qr_scans where ticket_id = :'tk' and action = 'sin_senal' and ok), 'sin señal: una fila aunque se reintente');

-- Solo el dueño ve el registro; nadie lo cambia.
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check((select count(*) = 0 from qr_scans), 'la puerta no ve el registro');
select pg_temp.check(pg_temp.err(format('select qr_scans_overview(%L)', :'ev')) like 'Sin permiso%', 'la puerta no usa el panel');
select pg_temp.check(pg_temp.err('select private.pass_check_core(''x'', ''a'', ''b'', null)') <> 'SIN ERROR', 'la función de adentro no se llama directo');
select pg_temp.as_user(:'owner');
select qr_scans_overview(:'ev', null, null, null, :'tk') as ov \gset
select pg_temp.check((:'ov'::jsonb->'totales'->>'total')::int = 5 and (:'ov'::jsonb->'totales'->>'invalidos')::int = 2 and (:'ov'::jsonb->'totales'->>'sin_senal')::int = 1, 'historial de la entrada');
select qr_scans_overview(:'ev', 'puerta', 'invalidos', '30999888') as ov2 \gset
select pg_temp.check(jsonb_array_length(:'ov2'::jsonb->'filas') = 2 and (:'ov2'::jsonb->'totales'->'motivos'->>'usada')::int = 1, 'filtros por lugar, resultado y DNI');
reset role;
select pg_temp.check(pg_temp.err('update qr_scans set ok = true') like 'Los escaneos no se modifican%', 'los escaneos no se cambian');
rollback;
\echo 'OK: escaneos de QR'
