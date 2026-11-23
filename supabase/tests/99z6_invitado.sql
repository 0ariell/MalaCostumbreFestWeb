\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
\set g 'a1200000-0000-4000-8000-000000000001'
\set p 'a1200000-0000-4000-8000-000000000002'
\set ev2 'e1200000-0000-4000-8000-000000000002'
\set ev3 'e1200000-0000-4000-8000-000000000003'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Rol invitado: solo mira, por fecha y por interruptor'

begin;
-- Dos fechas futuras abiertas (para probar que el invitado no se comparte) y una persona de cada tipo.
insert into events (id, name, starts_at, venue, capacity, status) values
  (:'ev2', 'Invitado 2', now() + interval '10 days', 'Sucht', 400, 'borrador'),
  (:'ev3', 'Invitado 3', now() + interval '20 days', 'Sucht', 400, 'borrador');
insert into event_roles (user_id, event_id, role, active) values (:'owner', :'ev2', 'owner', true), (:'owner', :'ev3', 'owner', true)
  on conflict (user_id, event_id, role) do update set active = true;
insert into auth.users (id, email) values (:'g', 'invitada@example.test'), (:'p', 'puerta-nueva@example.test');
insert into profiles (id, name, email, dni, phone) values
  (:'g', 'Invitada', 'invitada@example.test', '40111222', '1155550000'),
  (:'p', 'Puerta Nueva', 'puerta-nueva@example.test', '40111333', null)
  on conflict (id) do update set name = excluded.name, email = excluded.email;

-- Invitar con el flujo de siempre (el dueño anota mail y rol; con cuenta, se aplica al instante).
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
insert into event_invitations (event_id, email, name, role, created_by) values (:'ev2', 'invitada@example.test', 'Invitada', 'invitado', :'owner');
insert into event_invitations (event_id, email, name, role, created_by) values (:'ev2', 'puerta-nueva@example.test', 'Puerta', 'puerta', :'owner');
insert into event_invitations (event_id, email, name, role, created_by) values (:'ev2', 'pendiente@example.test', 'Sin cuenta', 'invitado', :'owner');
-- Al tocar un acceso (por ejemplo, devolverlo) se reparte el equipo entre las fechas abiertas.
update event_roles set active = true where event_id = :'ev2' and user_id in (:'g', :'p');
reset role;
select pg_temp.check((select active from event_roles where user_id = :'g' and event_id = :'ev2' and role = 'invitado'), 'la invitación como invitado se aplica');
select pg_temp.check(exists (select 1 from event_roles where user_id = :'p' and event_id = :'ev3' and role = 'puerta'), 'control: la puerta sí se comparte entre fechas abiertas');
select pg_temp.check(not exists (select 1 from event_roles where user_id = :'g' and event_id <> :'ev2'), 'el invitado NO se copia a otras fechas abiertas');
select pg_temp.check(not exists (select 1 from promoters where user_id = :'g'), 'un invitado no tiene código de venta');
select pg_temp.check(not exists (select 1 from guest_access where user_id = :'g'), 'al invitar, todo apagado');

-- Crear una fecha copiando el equipo no se lleva invitados ni sus invitaciones pendientes.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_create_event(:'ev2', jsonb_build_object('name', 'Copia', 'starts_at', now() + interval '30 days')) as ev4 \gset
reset role;
select pg_temp.check(not exists (select 1 from event_roles where user_id = :'g' and event_id = :'ev4'), 'nueva fecha: sin el invitado');
select pg_temp.check(exists (select 1 from event_roles where user_id = :'p' and event_id = :'ev4' and role = 'puerta'), 'nueva fecha: control, la puerta sí');
select pg_temp.check(not exists (select 1 from event_invitations where event_id = :'ev4' and role = 'invitado'), 'nueva fecha: sin invitaciones de invitado');

-- La misma persona, invitada también a la fecha con datos (ev). Sin interruptores no ve nada.
insert into event_roles (user_id, event_id, role, active) values (:'g', :'ev', 'invitado', true);
select count(*) filter (where active) as act from event_roles where event_id = :'ev' \gset
select id as tk from tickets where event_id = :'ev' and status = 'valida' limit 1 \gset
set role authenticated;
select set_config('request.jwt.claim.sub', :'g', true);
select pg_temp.check(guest_view(:'ev') ? 'event' and not (guest_view(:'ev') ?| array['ventas', 'ingreso', 'barra']), 'sin interruptores: solo el nombre de la fecha');
select pg_temp.check(guest_view(:'ev')->'scopes' = '[]'::jsonb, 'sin interruptores: lista vacía');
select pg_temp.check(pg_temp.err(format('select guest_buyers(%L)', :'ev')) like 'No tenés acceso%', 'sin compradores no ve compradores');
-- No lee ninguna tabla con datos de la fiesta.
select pg_temp.check((select count(*) from orders) = 0, 'no lee compras');
select pg_temp.check((select count(*) from order_items) = 0, 'no lee ítems de compras');
select pg_temp.check((select count(*) from tickets) = 0, 'no lee entradas');
select pg_temp.check((select count(*) from profiles where id <> :'g') = 0, 'no lee perfiles ajenos');
select pg_temp.check((select count(*) from bar_sales) = 0, 'no lee ventas de barra');
select pg_temp.check((select count(*) from qr_scans) = 0, 'no lee escaneos');
select pg_temp.check((select count(*) from checkins) = 0, 'no lee ingresos');
select pg_temp.check((select count(*) from wallets) = 0, 'no lee saldos');
select pg_temp.check((select count(*) from cash_ledger) = 0, 'no lee caja');
select pg_temp.check((select count(*) from audit_log) = 0, 'no lee auditoría');
select pg_temp.check((select count(*) from event_invitations) = 0, 'no lee invitaciones');
select pg_temp.check((select count(*) from event_roles where user_id <> :'g') = 0, 'no lee accesos ajenos');
select pg_temp.check(pg_temp.err('select * from guest_access') like '%permission denied%', 'no lee la tabla de permisos');
select pg_temp.check(pg_temp.err(format('update guest_access set scopes = %L', '{ventas}')) like '%permission denied%', 'no se prende nada solo');
-- Funciones que daban datos a "cualquiera del equipo": al invitado no.
select pg_temp.check(sync_markers(:'ev') is null, 'sin marcadores de sincronización');
select pg_temp.check(data_version(:'ev') is null, 'sin versión de datos');
select pg_temp.check(not private.changes_ok('cambios:' || :'ev'), 'sin avisos en vivo');
select pg_temp.check(not private.catalog_visible(:'ev2'), 'sin catálogo de una fecha en borrador');
select pg_temp.check((select count(*) from ticket_types where event_id = :'ev2') = 0, 'no ve las entradas de una fecha en borrador');
select pg_temp.check((select count(*) from jsonb_array_elements(my_events()) e where e->>'id' = :'ev' and e->'roles' ? 'invitado' and e->'revenue' = 'null'::jsonb and e->'sold' = 'null'::jsonb and e->'inside' = 'null'::jsonb) = 1,
  'elige la fecha en my_events, sin cifras');
select pg_temp.check(exists (select 1 from events where id = :'ev2'), 've el nombre de su fecha aunque esté en borrador');
-- Nunca escribe: dueño, puerta, barra, venta.
select pg_temp.check(pg_temp.err($q$select owner_web_save('marca', '{}')$q$) like 'Solo un dueño%', 'no edita la web');
select pg_temp.check(pg_temp.err(format('select owner_set_web_visible(%L, false)', :'ev')) like 'Solo un dueño%', 'no oculta la fecha');
select pg_temp.check(pg_temp.err(format('select owner_guest_set_scopes(%L, %L, %L)', :'ev', :'g', '{ventas,compradores}')) like 'Solo un dueño%', 'no se prende sus propios interruptores');
select pg_temp.check(pg_temp.err(format('select owner_guest_list(%L)', :'ev')) like 'Solo un dueño%', 'no ve la lista de invitados');
select pg_temp.check(pg_temp.err(format('select set_sale_status(%L, %L, null)', :'ev', 'en_venta')) <> 'SIN ERROR', 'no abre la venta');
select pg_temp.check(pg_temp.err(format('select bar_shift_open(%L, %L, 0, gen_random_uuid(), now())', :'ev', 'Barra 1')) <> 'SIN ERROR', 'no abre una caja');
select pg_temp.check(pg_temp.err(format('select bar_charge_v2(%L, null, %L, %L, %L, gen_random_uuid(), null, now())', :'ev', '[]', 'efectivo', 'Barra 1')) <> 'SIN ERROR', 'no cobra en la barra');
select pg_temp.check(pg_temp.err(format('select check_in(%L, %L, %L, false, now())', :'tk', 'Puerta', 'x')) <> 'SIN ERROR', 'no escanea');
select pg_temp.check((select count(*) from door_list_v2(:'ev')) = 0, 'no baja la lista de la puerta');
select pg_temp.check(pg_temp.err(format('select create_sales_link(%L, %L, %L)', :'ev', :'g', '[]')) <> 'SIN ERROR', 'no crea links de venta');
select pg_temp.check(pg_temp.err(format('select transactions_summary(%L, %L)', :'ev', 'entradas')) like 'Sin permiso%', 'no usa el resumen del dueño');
select pg_temp.check(pg_temp.err(format('select qr_scans_summary(%L)', :'ev')) like 'Sin permiso%', 'no usa los escaneos del dueño');
select pg_temp.check(pg_temp.err(format('select bar_summary(%L)', :'ev')) like 'Sin permiso%', 'no usa la barra del dueño');
select pg_temp.check(pg_temp.err(format($q$select create_order_for(%L, %L, '[{"x":1}]', '{"name":"Invitada","dni":"40111222","email":"invitada@example.test"}')$q$, :'g', :'ev2')) like '%permission denied%',
  'no llama a la compra directo');
reset role;
-- crear-pago la llama con la clave del servidor y el usuario verificado: con la venta cerrada, un invitado no compra (eso es una prueba del equipo).
select pg_temp.check(pg_temp.err(format($q$select create_order_for(%L, %L, '[{"x":1}]', '{"name":"Invitada","dni":"40111222","email":"invitada@example.test"}')$q$, :'g', :'ev2')) like 'La venta no está abierta%',
  'no compra con la venta cerrada');
set role authenticated;
select set_config('request.jwt.claim.sub', :'g', true);
update event_roles set active = true where event_id = :'ev';
reset role;
select pg_temp.check((select count(*) filter (where active) from event_roles where event_id = :'ev') = :act, 'no cambia accesos');
select pg_temp.check((select status from tickets where id = :'tk') = 'valida', 'la entrada sigue sin usar');

-- Un no-dueño del equipo tampoco cambia interruptores.
set role authenticated;
select set_config('request.jwt.claim.sub', :'bar', true);
select pg_temp.check(pg_temp.err(format('select owner_guest_set_scopes(%L, %L, %L)', :'ev', :'g', '{ventas}')) like 'Solo un dueño%', 'la barra no cambia interruptores');
select pg_temp.check(pg_temp.err(format('select guest_view(%L)', :'ev')) like 'No tenés acceso%', 'quien no es invitado no usa guest_view');

-- El dueño prende "ventas".
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select owner_guest_set_scopes(%L, %L, %L)', :'ev', :'g', '{todo}')) like 'Permiso desconocido%', 'solo los 4 interruptores');
select pg_temp.check(pg_temp.err(format('select owner_guest_set_scopes(%L, %L, %L)', :'ev', :'bar', '{ventas}')) like 'Esa persona no es invitada%', 'solo a invitados');
select pg_temp.check(owner_guest_set_scopes(:'ev', :'g', '{ventas,ventas}') = '["ventas"]'::jsonb, 'prende ventas');
select pg_temp.check((select count(*) from jsonb_array_elements(owner_guest_list(:'ev')) x where x->>'user_id' = :'g' and x->'scopes' = '["ventas"]'::jsonb) = 1, 'la lista del dueño lo muestra');
select transactions_summary(:'ev', 'entradas', null, null, 'dia') as tx \gset
select qr_scans_summary(:'ev', null, null, 'hora') as qs \gset
select bar_summary(:'ev') as bs \gset
reset role;
select coalesce(sum(total + coalesce(balance_paid, 0)), 0) + (select coalesce(sum(amount), 0) from outside_sales where event_id = :'ev') as gross
  from orders where event_id = :'ev' and status = 'pagada' \gset
select count(*) as sold from tickets where event_id = :'ev' and status <> 'anulada' \gset

set role authenticated;
select set_config('request.jwt.claim.sub', :'g', true);
select guest_view(:'ev') as gv \gset
select pg_temp.check((:'gv'::jsonb ? 'ventas') and not (:'gv'::jsonb ?| array['ingreso', 'barra']), 'con ventas ve solo ventas');
select pg_temp.check((:'gv'::jsonb->'ventas'->>'recaudado')::bigint = :gross and :gross > 0, 'recaudado igual al Inicio del dueño');
select pg_temp.check((:'gv'::jsonb->'ventas'->>'vendidas')::bigint = :sold, 'vendidas igual al Inicio del dueño');
select pg_temp.check((select jsonb_agg(x - 'personas' order by n) from jsonb_array_elements(:'gv'::jsonb->'ventas'->'por_tipo') with ordinality as t(x, n)) = :'tx'::jsonb->'por_tipo',
  'por tipo igual a Transacciones');
select pg_temp.check(:'gv'::jsonb->'ventas'->'por_publica' = :'tx'::jsonb->'por_publica', 'por pública igual a Transacciones');
select pg_temp.check(:'gv'::jsonb->'ventas'->'por_dia' = :'tx'::jsonb->'serie', 'por día igual a Transacciones');
select pg_temp.check(pg_temp.err(format('select guest_buyers(%L)', :'ev')) like 'No tenés acceso%', 'con ventas no ve compradores');
select pg_temp.check(not (guest_view(:'ev2') ? 'ventas'), 'en la otra fecha no tiene nada prendido');
select pg_temp.check(pg_temp.err(format('select guest_view(%L)', :'ev3')) like 'No tenés acceso%', 'no ve una fecha a la que no lo invitaron');
select pg_temp.check((select count(*) from orders) = 0, 'aun con ventas prendido, no lee la tabla de compras');
reset role;

-- Ingreso, barra y compradores.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_guest_set_scopes(:'ev', :'g', '{compradores,barra,ingreso}');
select set_config('request.jwt.claim.sub', :'g', true);
select guest_view(:'ev') as gv \gset
select pg_temp.check(not (:'gv'::jsonb ? 'ventas') and (:'gv'::jsonb ?& array['ingreso', 'barra']), 'apagar ventas la saca');
select pg_temp.check(:'gv'::jsonb->'scopes' = '["ingreso", "barra", "compradores"]'::jsonb, 'interruptores en orden fijo');
select pg_temp.check((:'gv'::jsonb->'ingreso'->>'entraron') = (:'qs'::jsonb->>'entraron') and (:'gv'::jsonb->'ingreso'->>'adentro') = (:'qs'::jsonb->>'adentro')
  and (:'gv'::jsonb->'ingreso'->>'rechazos') = (:'qs'::jsonb->>'rechazos') and :'gv'::jsonb->'ingreso'->'por_hora' = :'qs'::jsonb->'serie', 'ingreso igual a Escaneos de QR');
select pg_temp.check(not (:'gv'::jsonb->'ingreso' ? 'por_quien'), 'no ve quién escaneó');
select pg_temp.check((:'gv'::jsonb->'barra'->>'total') = (:'bs'::jsonb->>'total') and (:'gv'::jsonb->'barra'->>'efectivo') = (:'bs'::jsonb->>'cash')
  and (:'gv'::jsonb->'barra'->>'saldo') = (:'bs'::jsonb->>'wallet') and (:'gv'::jsonb->'barra'->>'total')::int > 0, 'barra igual al resumen de barra');
select pg_temp.check(not (:'gv'::jsonb->'barra' ? 'stations'), 'no ve cierres de caja');
select guest_buyers(:'ev') as gb \gset
select pg_temp.check((:'gb'::jsonb->>'total')::int > 0, 've compradores');
select pg_temp.check((:'gb'::jsonb->'rows'->0) ?& array['name', 'dni', 'email', 'phone', 'entradas', 'tipos'], 'con nombre, DNI, mail y teléfono');
select pg_temp.check(not ((:'gb'::jsonb->'rows'->0) ? 'total'), 'compradores no trae importes');
select pg_temp.check(jsonb_array_length(guest_buyers(:'ev', '', 2, 0)->'rows') <= 2, 'paginado');
select pg_temp.check((guest_buyers(:'ev', (:'gb'::jsonb->'rows'->0->>'dni'))->>'total')::int >= 1, 'busca por DNI');
select pg_temp.check((guest_buyers(:'ev', 'zzz-nadie-%')->>'total')::int = 0, 'busca sin comodines');
select pg_temp.check(pg_temp.err(format('select guest_buyers(%L)', :'ev2')) like 'No tenés acceso%', 'compradores de otra fecha: no');
reset role;
select pg_temp.check((:'gb'::jsonb->>'total')::int = (select count(*) from orders where event_id = :'ev' and status = 'pagada'), 'cuenta todas las compras pagadas');

-- Revocar (como cualquier acceso: active = false, sin borrar).
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
update event_roles set active = false where user_id = :'g' and event_id = :'ev' and role = 'invitado';
select set_config('request.jwt.claim.sub', :'g', true);
select pg_temp.check(pg_temp.err(format('select guest_view(%L)', :'ev')) like 'No tenés acceso%', 'revocado no ve nada');
select pg_temp.check(pg_temp.err(format('select guest_buyers(%L)', :'ev')) like 'No tenés acceso%', 'revocado no ve compradores');
select pg_temp.check((select count(*) from jsonb_array_elements(my_events()) e where e->>'id' = :'ev') = 0, 'revocado: la fecha sale de su lista');
reset role;
select pg_temp.check((select count(*) from audit_log where action = 'invitado.permisos' and event_id = :'ev') = 2, 'cada cambio de interruptores queda auditado');
select pg_temp.check((select detail->'despues' from audit_log where action = 'invitado.permisos' and event_id = :'ev' order by id desc limit 1) = '["ingreso", "barra", "compradores"]'::jsonb, 'la auditoría guarda antes y después');
select pg_temp.check((select scopes <> '{}' from guest_access where user_id = :'g' and event_id = :'ev'), 'revocado conserva los interruptores guardados');
-- Volver a darle acceso: arranca con todo apagado (no recupera los interruptores de antes).
reset role;
update event_roles set active = true where user_id = :'g' and event_id = :'ev' and role = 'invitado';
select pg_temp.check((select coalesce(scopes, '{}') = '{}' from guest_access where user_id = :'g' and event_id = :'ev'), 'reactivado arranca sin interruptores');
rollback;
\echo 'OK: rol invitado'
