\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set c1 '00000000-0000-0000-0000-0000000000e1'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Borrar como acción del negocio: solo dueños, con chequeo de plata y auditado'

begin;
-- ─── Una fecha vacía armada como una real: copia entradas, carta, equipo, comisiones y bloqueados de la fecha con ventas ──
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_create_event(:'ev', jsonb_build_object('name', 'Fecha  Para Borrar', 'starts_at', now() + interval '40 days'),
  '{"entradas": true, "barra": true, "equipo": true, "comisiones": true, "bloqueados": true}') as evd \gset
reset role;
insert into event_invitations (event_id, email, name, role, created_by) values (:'evd', 'nueva-puerta@example.test', 'Nueva', 'puerta', :'owner');
insert into event_roles (user_id, event_id, role, active) values ('00000000-0000-0000-0000-000000000005', :'evd', 'puerta', true), (:'org', :'evd', 'organizador', true) on conflict do nothing;
insert into promoters (user_id, event_id, code, slug) values ('00000000-0000-0000-0000-000000000004', :'evd', 'BORRAR1', 'borrar1') on conflict do nothing;
insert into coupons (event_id, code, kind, value, max_uses) values (:'evd', 'BORRAR10', 'porcentaje', 10, 5);
insert into blacklist (event_id, dni, name, reason) values (:'evd', '22333444', 'Bloqueado', 'prueba') on conflict do nothing;
insert into web_content (scope, draft, published) values (:'evd', '{"titulo": "x"}', '{"titulo": "x"}');
insert into web_versions (scope, content) values (:'evd', '{"titulo": "x"}');
insert into benefits (id, event_id, title, kind, amount) values ('b7000000-0000-4000-8000-000000000001', :'evd', 'Saldo libre', 'saldo', 5000);
insert into benefit_links (benefit_id, event_id) values ('b7000000-0000-4000-8000-000000000001', :'evd'), ('b7000000-0000-4000-8000-000000000001', :'evd');
insert into promoter_goals (event_id, min_count, reward) values (:'evd', 10, 20000);
insert into mail_outbox (event_id, kind, to_email, dedupe) values (:'evd', 'equipo', 'x@example.test', 'borrar-prueba-1');
select pg_temp.check((select count(*) from ticket_types where event_id = :'evd') > 0, 'la fecha vacía tiene entradas copiadas');
select pg_temp.check((select count(*) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'evd') > 0, 'y tandas');
select pg_temp.check((select count(*) from bar_products where event_id = :'evd') > 0, 'y carta');
select pg_temp.check((select count(*) from promoters where event_id = :'evd') > 0, 'y públicas');
select pg_temp.check((select count(*) from event_roles where event_id = :'evd') > 1, 'y equipo');

-- my_events: el dueño ve que se puede borrar; la fecha con ventas no, con el porqué.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((select (x->>'deletable')::boolean from jsonb_array_elements(my_events()) x where x->>'id' = :'evd'), 'my_events: la vacía se puede borrar');
select pg_temp.check((select not (x->>'deletable')::boolean and x->>'delete_block' like 'Tiene % entradas emitidas%' from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'my_events: la de ventas no, y dice por qué');
-- Un organizador (no dueño) no ve el porqué ni puede borrar.
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check((select x->'delete_block' = 'null'::jsonb and not (x->>'deletable')::boolean from jsonb_array_elements(my_events()) x where x->>'id' = :'evd'), 'my_events: organizador sin datos de borrado');
select pg_temp.check(pg_temp.err(format('select owner_delete_event(%L, %L)', :'evd', 'Fecha Para Borrar')) like 'Solo un dueño%', 'fecha: un organizador no puede');
select set_config('request.jwt.claim.sub', :'c1', true);
select pg_temp.check(pg_temp.err(format('select owner_delete_event(%L, %L)', :'evd', 'Fecha Para Borrar')) like 'Solo un dueño%', 'fecha: un cliente no puede');
-- Nombre mal escrito.
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select owner_delete_event(%L, %L)', :'evd', 'Fecha para borar')) like 'El nombre no coincide%', 'fecha: nombre mal escrito');
-- Con ventas se niega con el motivo.
select pg_temp.check(pg_temp.err(format('select owner_delete_event(%L, %L)', :'ev', 'Mala Costumbre')) like 'Tiene % entradas emitidas: no se puede borrar%', 'fecha con ventas: se niega');
-- El acceso directo a la tabla sigue cerrado.
select pg_temp.check(pg_temp.err(format('delete from events where id = %L', :'evd')) like '%permission denied%' or (select count(*) from events where id = :'evd') = 1, 'fecha: sin DELETE directo');
reset role;
select pg_temp.check(exists (select 1 from events where id = :'evd'), 'la fecha sigue ahí después de los intentos');

-- Una sola entrada emitida alcanza para que no se borre.
insert into tickets (id, order_id, event_id, ticket_type_id, batch_id, holder_name, holder_dni, status)
  select 'd7000000-0000-4000-8000-000000000001', o.id, :'evd', t.id, b.id, 'Una', '30000001', 'valida'
    from orders o, ticket_types t join batches b on b.ticket_type_id = t.id
   where o.event_id = :'ev' and t.event_id = :'evd' limit 1;
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select owner_delete_event(%L, %L)', :'evd', 'fecha para borrar')) = 'Tiene 1 entrada emitida: no se puede borrar. Cerrá la venta u ocultala de la web.', 'fecha con una sola entrada emitida: se niega');
reset role;
delete from tickets where id = 'd7000000-0000-4000-8000-000000000001';

-- Sin historial: se borra todo (hijos con cascade y sin cascade) y queda auditado sin fecha.
select count(*) as audit_before from audit_log where action = 'evento.borrar' \gset
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_delete_event(:'evd', '  fecha   para BORRAR ') as res \gset
reset role;
select pg_temp.check(not exists (select 1 from events where id = :'evd'), 'fecha borrada');
select pg_temp.check(not exists (select 1 from ticket_types where event_id = :'evd'), 'sin entradas');
select pg_temp.check(not exists (select 1 from batches b where not exists (select 1 from ticket_types t where t.id = b.ticket_type_id)), 'sin tandas sueltas');
select pg_temp.check(not exists (select 1 from bar_products where event_id = :'evd'), 'sin carta');
select pg_temp.check(not exists (select 1 from promoters where event_id = :'evd'), 'sin públicas');
select pg_temp.check(not exists (select 1 from event_roles where event_id = :'evd'), 'sin equipo');
select pg_temp.check(not exists (select 1 from event_invitations where event_id = :'evd'), 'sin invitaciones');
select pg_temp.check(not exists (select 1 from coupons where event_id = :'evd'), 'sin cupones');
select pg_temp.check(not exists (select 1 from blacklist where event_id = :'evd'), 'sin bloqueados');
select pg_temp.check(not exists (select 1 from benefits where event_id = :'evd') and not exists (select 1 from benefit_links where event_id = :'evd'), 'sin beneficios ni links');
select pg_temp.check(not exists (select 1 from promoter_goals where event_id = :'evd'), 'sin objetivos');
select pg_temp.check(not exists (select 1 from commission_rules where event_id = :'evd'), 'sin comisiones');
select pg_temp.check(not exists (select 1 from web_content where scope = :'evd') and not exists (select 1 from web_versions where scope = :'evd'), 'sin contenido web');
select pg_temp.check((:'res'::jsonb->>'entradas')::int > 0 and (:'res'::jsonb->>'web')::int = 2 and (:'res'::jsonb->>'invitaciones')::int >= 1, 'devuelve los conteos');
select pg_temp.check((select count(*) from audit_log where action = 'evento.borrar') = :audit_before + 1, 'queda auditado');
select pg_temp.check((select event_id is null and entity_id = :'evd' and detail->>'nombre' = 'Fecha  Para Borrar' and actor_id = :'owner'
  from audit_log where action = 'evento.borrar' order by id desc limit 1), 'auditoría: sin fecha, con id, nombre y quién');
select pg_temp.check(exists (select 1 from events where id = :'ev'), 'la fecha con ventas sigue intacta');

-- La única fecha real no se borra (aunque no tenga ventas), ni la fiesta de prueba.
select pg_temp.check(private.event_delete_block(:'ev') like 'Tiene %' or private.event_delete_block(:'ev') like 'Es la única%', 'la real con ventas no se puede');
insert into events (id, name, starts_at, venue, capacity, status, is_sandbox) values ('e7000000-0000-4000-8000-0000000000aa', 'PRUEBA · x', now(), 'Sucht', 10, 'en_venta', true);
select pg_temp.check(private.event_delete_block('e7000000-0000-4000-8000-0000000000aa') like 'Es la fiesta de prueba%', 'la fiesta de prueba no se borra por acá');
create temp table only_one as select id from events where not is_sandbox;
update events set is_sandbox = true where id <> :'ev' and not is_sandbox;
select pg_temp.check(private.event_delete_block(:'ev') = 'Es la única fecha: tiene que quedar al menos una.', 'la única fecha real no se borra');
update events set is_sandbox = false where id in (select id from only_one);

-- ─── Tipo de entrada ──
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select id as tt_sold, name as tt_sold_name from ticket_types where event_id = :'ev' and exists (select 1 from tickets k where k.ticket_type_id = ticket_types.id) limit 1 \gset
reset role;
insert into ticket_types (id, event_id, name, kind) values ('a7000000-0000-4000-8000-000000000001', :'ev', 'Borrable', 'general');
insert into batches (id, ticket_type_id, name, price, quota, sort_order) values
  ('a7000000-0000-4000-8000-0000000000b1', 'a7000000-0000-4000-8000-000000000001', 'T1', 1000, 10, 1),
  ('a7000000-0000-4000-8000-0000000000b2', 'a7000000-0000-4000-8000-000000000001', 'T2', 2000, 10, 2);
set role authenticated;
select set_config('request.jwt.claim.sub', :'c1', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_ticket_type('a7000000-0000-4000-8000-000000000001', 'Borrable')$q$) like 'Solo un dueño%', 'entrada: un no-dueño no puede');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_ticket_type('a7000000-0000-4000-8000-000000000001', 'Borable')$q$) like 'El nombre no coincide%', 'entrada: nombre mal escrito');
select pg_temp.check(pg_temp.err(format('select owner_delete_ticket_type(%L, %L)', :'tt_sold', :'tt_sold_name')) like 'Tiene % entrada% emitida%: no se puede borrar. Archivala%', 'entrada con ventas: se niega y sugiere archivar');
-- Sin DELETE directo por REST (la política ya no deja pasar filas).
delete from ticket_types where id = 'a7000000-0000-4000-8000-000000000001';
delete from batches where id = 'a7000000-0000-4000-8000-0000000000b2';
reset role;
select pg_temp.check((select count(*) from batches where ticket_type_id = 'a7000000-0000-4000-8000-000000000001') = 2, 'entrada y tandas: el DELETE directo no borra nada');
-- Premio de un objetivo: se niega.
insert into promoter_goals (id, event_id, min_count, reward, reward_ticket_type_id) values ('a7000000-0000-4000-8000-0000000000c1', :'ev', 50, 0, 'a7000000-0000-4000-8000-000000000001');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_ticket_type('a7000000-0000-4000-8000-000000000001', 'Borrable')$q$) like 'Es el premio de un objetivo%', 'entrada premio de objetivo: se niega');
-- Objetivo sin premios entregados: se borra (y deja de bloquear la entrada).
select owner_delete_goal('a7000000-0000-4000-8000-0000000000c1');
-- Ahora sí: se borra con sus tandas.
select owner_delete_ticket_type('a7000000-0000-4000-8000-000000000001', ' borrable ');
reset role;
select pg_temp.check(not exists (select 1 from promoter_goals where id = 'a7000000-0000-4000-8000-0000000000c1'), 'objetivo borrado');
select pg_temp.check(not exists (select 1 from ticket_types where id = 'a7000000-0000-4000-8000-000000000001'), 'entrada borrada');
select pg_temp.check(not exists (select 1 from batches where ticket_type_id = 'a7000000-0000-4000-8000-000000000001'), 'con sus tandas');
select pg_temp.check(exists (select 1 from audit_log where action = 'entrada.borrar' and entity_id = 'a7000000-0000-4000-8000-000000000001' and event_id = :'ev' and (detail->>'tandas')::int = 2), 'entrada: auditada');
select pg_temp.check(exists (select 1 from audit_log where action = 'objetivo.borrar' and entity_id = 'a7000000-0000-4000-8000-0000000000c1'), 'objetivo: auditado');

-- ─── Tanda ──
select b.id as b_sold from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'ev' and b.sold > 0 limit 1 \gset
insert into ticket_types (id, event_id, name, kind) values ('a7000000-0000-4000-8000-000000000002', :'ev', 'Con tandas', 'general');
insert into batches (id, ticket_type_id, name, price, quota, sort_order) values
  ('a7000000-0000-4000-8000-0000000000b3', 'a7000000-0000-4000-8000-000000000002', 'T1', 1000, 10, 1),
  ('a7000000-0000-4000-8000-0000000000b4', 'a7000000-0000-4000-8000-000000000002', 'T2', 2000, 10, 2);
insert into benefits (id, event_id, title, kind, ticket_type_id, batch_id) values ('b7000000-0000-4000-8000-000000000002', :'ev', 'Regalo T2', 'entrada', 'a7000000-0000-4000-8000-000000000002', 'a7000000-0000-4000-8000-0000000000b4');
set role authenticated;
select set_config('request.jwt.claim.sub', :'c1', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_batch('a7000000-0000-4000-8000-0000000000b3')$q$) like 'Solo un dueño%', 'tanda: un no-dueño no puede');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select owner_delete_batch(%L)', :'b_sold')) like 'Ya tiene ventas o reservas%', 'tanda con ventas: se niega');
select pg_temp.check(pg_temp.err($q$select owner_delete_batch('a7000000-0000-4000-8000-0000000000b4')$q$) like 'Hay regalos que salen de esta tanda%', 'tanda con regalos: se niega');
select owner_delete_batch('a7000000-0000-4000-8000-0000000000b3');
reset role;
select pg_temp.check(not exists (select 1 from batches where id = 'a7000000-0000-4000-8000-0000000000b3'), 'tanda borrada');
select pg_temp.check(exists (select 1 from batches where id = 'a7000000-0000-4000-8000-0000000000b4'), 'la otra tanda sigue');
select pg_temp.check(exists (select 1 from audit_log where action = 'tanda.borrar' and entity_id = 'a7000000-0000-4000-8000-0000000000b3' and event_id = :'ev'), 'tanda: auditada');

-- ─── Beneficio ──
insert into benefit_links (id, benefit_id, event_id) values ('b7000000-0000-4000-8000-0000000000f1', 'b7000000-0000-4000-8000-000000000002', :'ev'), ('b7000000-0000-4000-8000-0000000000f2', 'b7000000-0000-4000-8000-000000000002', :'ev');
update benefit_links set claimed_by = '00000000-0000-0000-0000-000000000007', claimed_at = now() where id = 'b7000000-0000-4000-8000-0000000000f1';
set role authenticated;
select set_config('request.jwt.claim.sub', :'c1', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_benefit('b7000000-0000-4000-8000-000000000002')$q$) like 'Solo un dueño%', 'beneficio: un no-dueño no puede');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_benefit('b7000000-0000-4000-8000-000000000002')$q$) = 'Ya reclamaron 1 link: no se puede borrar. Anulá los links libres para que nadie más lo reclame.', 'beneficio reclamado: se niega');
reset role;
update benefit_links set claimed_by = null, claimed_at = null where id = 'b7000000-0000-4000-8000-0000000000f1';
update benefit_links set revoked = true where id = 'b7000000-0000-4000-8000-0000000000f2';
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_delete_benefit('b7000000-0000-4000-8000-000000000002');
-- Y ya sin regalos, la tanda también se puede borrar.
select owner_delete_batch('a7000000-0000-4000-8000-0000000000b4');
reset role;
select pg_temp.check(not exists (select 1 from benefits where id = 'b7000000-0000-4000-8000-000000000002') and not exists (select 1 from benefit_links where benefit_id = 'b7000000-0000-4000-8000-000000000002'), 'beneficio borrado con sus links libres');
select pg_temp.check(exists (select 1 from audit_log where action = 'beneficio.borrar' and entity_id = 'b7000000-0000-4000-8000-000000000002' and (detail->>'links')::int = 2), 'beneficio: auditado');

-- ─── Objetivo con premio entregado: se niega ──
insert into promoter_goals (id, event_id, min_count, reward) values ('a7000000-0000-4000-8000-0000000000c2', :'ev', 1, 1000);
insert into goal_awards (goal_id, promoter_id, order_id) select 'a7000000-0000-4000-8000-0000000000c2', '00000000-0000-0000-0000-000000000003', id from orders where event_id = :'ev' limit 1;
set role authenticated;
select set_config('request.jwt.claim.sub', :'c1', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_goal('a7000000-0000-4000-8000-0000000000c2')$q$) like 'Solo un dueño%', 'objetivo: un no-dueño no puede');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_goal('a7000000-0000-4000-8000-0000000000c2')$q$) = 'Ya lo ganó 1 pública: no se puede borrar. Pausalo para que no cuente más.', 'objetivo ganado: se niega');
reset role;

-- ─── Producto de la carta ──
insert into bar_products (id, event_id, name, category, price) values
  ('a7000000-0000-4000-8000-0000000000d1', :'ev', 'Vendido una vez', 'tragos', 5000),
  ('a7000000-0000-4000-8000-0000000000d2', :'ev', 'Nunca vendido', 'tragos', 5000);
insert into bar_product_costs (product_id, event_id, unit_cost) values ('a7000000-0000-4000-8000-0000000000d2', :'ev', 2000);
-- Una venta vieja (sin caja abierta ahora): se cargan sin los disparadores de la barra.
set local session_replication_role = replica;
insert into bar_sales (event_id, station, items, total, by)
  values (:'ev', 'Barra 1', jsonb_build_array(jsonb_build_object('product_id', 'a7000000-0000-4000-8000-0000000000d1', 'quantity', 1)), 5000, :'owner');
set local session_replication_role = default;
set role authenticated;
select set_config('request.jwt.claim.sub', :'c1', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_bar_product('a7000000-0000-4000-8000-0000000000d2')$q$) like 'Solo un dueño%', 'producto: un no-dueño no puede');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err($q$select owner_delete_bar_product('a7000000-0000-4000-8000-0000000000d1')$q$) like 'Ya se vendió en la barra%Disponible%', 'producto vendido (en bar_sales.items): se niega');
-- Sin DELETE directo.
delete from bar_products where id = 'a7000000-0000-4000-8000-0000000000d2';
select owner_delete_bar_product('a7000000-0000-4000-8000-0000000000d2');
reset role;
select pg_temp.check(exists (select 1 from bar_products where id = 'a7000000-0000-4000-8000-0000000000d1'), 'el vendido sigue');
select pg_temp.check(not exists (select 1 from bar_products where id = 'a7000000-0000-4000-8000-0000000000d2') and not exists (select 1 from bar_product_costs where product_id = 'a7000000-0000-4000-8000-0000000000d2'), 'producto borrado con su costo');
select pg_temp.check(exists (select 1 from audit_log where action = 'barra.producto_borrado' and entity_id = 'a7000000-0000-4000-8000-0000000000d2' and event_id = :'ev'), 'producto: auditado');

-- La lista negra sigue andando como antes (Desbloquear por REST).
insert into blacklist (event_id, dni, name, reason) values (:'ev', '22999888', 'Para desbloquear', 'prueba');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
delete from blacklist where event_id = :'ev' and dni = '22999888';
reset role;
select pg_temp.check(not exists (select 1 from blacklist where event_id = :'ev' and dni = '22999888'), 'Desbloquear sigue andando');
rollback;
\echo 'OK: borrar como acción del negocio'
