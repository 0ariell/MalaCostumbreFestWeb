\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set a '00000000-0000-0000-0000-000000000003'
\set b '00000000-0000-0000-0000-000000000004'
\set puerta '00000000-0000-0000-0000-000000000005'
\set cli '00000000-0000-0000-0000-000000000007'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
\echo 'Revisión de permisos (F9.5, 25/12)'
begin;
update events set status = 'en_venta', settings = settings || '{"mp_fee_pct":6,"goal_mode":"mayor","goal_basis":"pagadas","show_remaining":true}' where id = :'ev';
update event_roles set active = true where event_id = :'ev' and user_id in (:'owner', :'org', :'a', :'b', :'puerta');
update event_roles set parent_id = case when user_id = :'a' then :'org'::uuid end where event_id = :'ev' and role = 'rrpp' and user_id in (:'a', :'b');
delete from event_roles where user_id = :'cli' and role <> 'cliente';
update ticket_types set commission_pct = 12 where event_id = :'ev';
insert into events (id, name, starts_at, venue, status, capacity) values ('e0000000-0000-0000-0000-0000000000f5', 'Otra', now() + interval '40 days', 'x', 'en_venta', 10);
select id as tk from tickets where event_id = :'ev' limit 1 \gset
select count(*) as n0 from qr_scans \gset
grant select on qr_scans to authenticated;

-- 1) Lecturas de QR: un cliente no deja rastros falsos; la puerta sí anota el QR de otra fiesta.
select set_config('request.headers', '{"x-mc-evento":"e0000000-0000-0000-0000-0000000000f5"}', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', :'cli', true);
select door_admit(:'tk', 'Falsa', 'x'), pass_admit(:'tk', 1, 'Falsa', 'x'), pass_check('MC1.' || :'tk' || '.S.000000000000', 'Falsa', 'x'),
  bar_lookup_v2('MC1.' || :'tk' || '.S.000000000000'), door_sync(jsonb_build_array(jsonb_build_object('ticket_id', :'tk', 'at', now())), 'Falsa', 'x');
select set_config('request.jwt.claim.sub', :'a', true);
select door_admit(:'tk', 'Falsa', 'x');
reset role;
select pg_temp.check((select count(*) from qr_scans) = :n0, 'cliente y pública no escriben lecturas');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'puerta', true);
select pg_temp.check(door_admit(:'tk', 'Puerta 1', 'x')->>'reason' = 'otra_fiesta', 'la puerta recibe el aviso de otra fiesta');
reset role;
select pg_temp.check((select count(*) from qr_scans) = :n0 + 1, 'la lectura de la puerta queda anotada');
select set_config('request.headers', '', true);

-- 2) Públicas: nadie de afuera; cada una lo suyo; organizador su equipo; dueño todas.
set local role anon;
select pg_temp.check((select count(*) from promoters) = 0, 'sin cuenta no ve públicas');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'cli', true);
select pg_temp.check((select count(*) from promoters) = 0, 'cliente no ve públicas');
select set_config('request.jwt.claim.sub', :'puerta', true);
select pg_temp.check((select count(*) from promoters) = 0, 'puerta no ve públicas');
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.check((select array_agg(user_id) from promoters where event_id = :'ev') = array[:'a'::uuid], 'pública ve solo su fila');
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check((select bool_or(user_id = :'a') and not bool_or(user_id = :'b') from promoters where event_id = :'ev'), 'organizador ve su equipo y no el ajeno');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((select count(*) from promoters where event_id = :'ev' and user_id in (:'a', :'b')) = 2, 'dueño ve todas');
update promoters set cash_limit = 12345 where event_id = :'ev' and user_id = :'a';
select pg_temp.check((select cash_limit = 12345 from promoters where event_id = :'ev' and user_id = :'a'), 'el dueño sigue ajustando a una pública');
reset role;
select slug from promoters where event_id = :'ev' and user_id = :'a' \gset
set local role anon;
select pg_temp.check(promoter_public(:'ev', :'slug') is not null, 'el link de una pública sigue andando sin cuenta');

-- Decisión 025: los totales de la fecha, solo para dueños; el organizador sigue eligiendo la fecha y viendo a su equipo.
set local role authenticated;
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check((select x->'roles' ? 'organizador' and x->'revenue' = 'null'::jsonb and x->'sold' = 'null'::jsonb and x->'quota' = 'null'::jsonb and x->'inside' = 'null'::jsonb
  from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'organizador sin totales de la fecha');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((select x->>'revenue' is not null and x->>'sold' is not null and x->>'quota' is not null and x->>'inside' is not null
  from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'dueño con totales de la fecha');
reset role;
set local role anon;

-- 3) Catálogo público sin cifras internas, y completo para vender.
select pg_temp.check(not exists (select 1 from jsonb_array_elements(ticket_catalog(:'ev')->0->'ticket_types') t where t ? 'commission_pct'), 'catálogo sin comisión');
select pg_temp.check(not (ticket_catalog(:'ev')->0->'settings' ?| array['mp_fee_pct', 'goal_mode', 'goal_basis']), 'catálogo sin ajustes internos');
select pg_temp.check((ticket_catalog(:'ev')->0->'settings'->>'show_remaining')::boolean and ticket_catalog(:'ev')->0 ? 'starts_at'
  and jsonb_array_length(ticket_catalog(:'ev')->0->'ticket_types'->0->'batches') > 0 and ticket_catalog(:'ev')->0->'ticket_types'->0 ? 'max_per_order', 'catálogo con lo necesario');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'cli', true);
select pg_temp.check(not (my_bootstrap(:'ev')->'event'->'settings' ?| array['mp_fee_pct', 'goal_mode', 'goal_basis'])
  and not exists (select 1 from jsonb_array_elements(my_bootstrap(:'ev')->'ticket_types') t where t ? 'commission_pct')
  and (my_bootstrap(:'ev')->'event'->'settings' ? 'show_remaining'), 'con cuenta, lo mismo');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((select count(*) > 0 and bool_and(commission_pct = 12) from ticket_type_private where event_id = :'ev'), 'el panel del dueño sigue leyendo la comisión');
reset role;

-- 4) Fiesta de prueba: sin pagos reales. La misma transferencia sí se sugiere en la fiesta real.
insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, pay_method, subtotal, fees, total, reserved_until, created_by, short_code)
  values ('d0000000-0000-4000-8000-0000000000f5', :'ev', :'cli', 'Prueba', '30111222', 'p@test.com', 'online', 'pendiente', 'transferencia', 7777, 0, 7777, now() + interval '1 day', :'cli', 'F95TEST');
insert into mp_payments (id, event_id, status, operation_type, amount, date_created, date_approved, detail)
  values ('F95-1', :'ev', 'approved', 'account_fund', 7777, now(), now(), '{"payer":{"identification":{"number":"20301112229"}}}');
set local role authenticated;
select pg_temp.check(exists (select 1 from jsonb_array_elements(transfer_suggestions(:'ev')) s where s->>'pago' = 'F95-1'), 'fiesta real: se sugiere');
reset role;
insert into events (id, name, starts_at, venue, status, capacity, is_sandbox) select 'e0000000-0000-0000-0000-0000000000f6', 'Prueba', now() + interval '1 day', 'x', 'en_venta', 10, true
  where not exists (select 1 from events where is_sandbox);
select id as sb from events where is_sandbox limit 1 \gset
insert into event_roles (user_id, event_id, role, active) values (:'cli', :'sb', 'owner', true) on conflict (user_id, event_id, role) do update set active = true;
update orders set event_id = :'sb' where id = 'd0000000-0000-4000-8000-0000000000f5';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'cli', true);
select pg_temp.check(transfer_suggestions(:'sb') = '[]'::jsonb, 'fiesta de prueba: ningún pago real');
-- Un dueño de prueba tampoco anota lecturas sobre una entrada real.
select set_config('request.headers', json_build_object('x-mc-evento', :'sb')::text, true);
select pg_temp.check(door_admit(:'tk', 'Falsa', 'x')->>'reason' = 'otra_fiesta', 'recibe otra fiesta');
reset role;
select pg_temp.check((select count(*) from qr_scans) = :n0 + 1, 'el dueño de prueba no escribe lecturas de la fiesta real');
rollback;

-- 5) Sin cuenta: ninguna escritura directa ni la función de crear entradas.
select pg_temp.check(not exists (select 1 from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'
  and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')), 'sin cuenta no hay permisos de escritura en tablas');
select pg_temp.check(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('create_ticket_type_with_batch', 'create_extra_with_batch')
  and has_function_privilege('anon', p.oid, 'execute')), 'sin cuenta no se llama a crear entradas');
create table public.zz_nueva (id int);
select pg_temp.check(not has_table_privilege('anon', 'public.zz_nueva', 'insert') and not has_table_privilege('anon', 'public.zz_nueva', 'delete'), 'una tabla nueva nace sin escritura para quien no tiene cuenta');
drop table public.zz_nueva;
select pg_temp.check((select bool_and(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'create_ticket_type_with_batch' and p.pronargs = 14), 'el dueño sigue creando entradas');
select pg_temp.check((select count(*) = 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'create_extra_with_batch' and has_function_privilege('authenticated', p.oid, 'execute')), 'el dueño sigue pudiendo');
\echo 'OK: revisión de permisos'
