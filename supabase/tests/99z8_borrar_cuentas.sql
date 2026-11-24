-- Borrar cuentas, quitar del equipo y cancelar invitaciones (supabase/migrations/20261124000200_borrar_cuentas.sql).
\set ON_ERROR_STOP on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set ph '00000000-0000-0000-0000-00000000dead'
\set puerta2 'b0c00000-0000-4000-8000-000000000001'
\set vende 'b0c00000-0000-4000-8000-000000000002'
\set compra 'b0c00000-0000-4000-8000-000000000003'
\set owner2 'b0c00000-0000-4000-8000-000000000004'
\set cajero 'b0c00000-0000-4000-8000-000000000005'
\set futuro 'b0c00000-0000-4000-8000-000000000006'
\set past 'e0c00000-0000-4000-8000-000000000009'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;

begin;
-- Pruebas anteriores pueden haber dejado la fecha terminada o en el pasado: acá es una fecha viva y futura.
update events set status = 'en_venta', starts_at = now() + interval '30 days' where id = :'ev';
-- La cuenta "Cuenta eliminada" existe con su login
select pg_temp.check(exists (select 1 from auth.users where id = :'ph') and exists (select 1 from profiles where id = :'ph' and name = 'Cuenta eliminada'),
  'existe la cuenta "Cuenta eliminada" con su login');

insert into auth.users (id, email, raw_user_meta_data) values
  (:'puerta2', 'puerta2@example.test', '{"name":"Puerta Dos","dni":"30111222"}'),
  (:'vende', 'vende@example.test', '{"name":"Vende Mucho","dni":"30111333"}'),
  (:'compra', 'compra@example.test', '{"name":"Comprador Real","dni":"30111444"}'),
  (:'owner2', 'owner2@example.test', '{"name":"Otro Dueño","dni":"30111555"}'),
  (:'cajero', 'cajero@example.test', '{"name":"Cajero Abierto","dni":"30111666"}'),
  (:'futuro', 'futuro@example.test', '{"name":"Va Al Futuro","dni":"30111777"}');
insert into event_roles (user_id, event_id, role) values
  (:'puerta2', :'ev', 'puerta'), (:'vende', :'ev', 'rrpp'), (:'cajero', :'ev', 'barra'), (:'owner2', :'ev', 'owner');
insert into promoters (user_id, event_id, code, slug) values (:'vende', :'ev', 'VENDE', 'vende');
-- Una venta con el código de "vende" (fecha viva)
insert into orders (event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, promoter_id, pay_method)
  values (:'ev', '00000000-0000-0000-0000-000000000007', 'cliente', '40000007', 'cliente@t', 'online', 'pagada', 1000, 1000,
          '00000000-0000-0000-0000-000000000007', :'vende', 'mp');

-- ===== Quitar del equipo =====
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((owner_remove_team_member(:'ev', :'puerta2') -> 'roles') ? 'puerta', 'quitar del equipo sin historial: responde los roles');
select pg_temp.check(not exists (select 1 from event_roles where user_id = :'puerta2' and event_id = :'ev'), 'quitar del equipo sin historial: el rol se borra');
select pg_temp.check(pg_temp.err(format('select owner_remove_team_member(%L,%L)', :'ev', :'vende')) like '%ventas%Quitar acceso%',
  'con ventas en la fecha se niega y sugiere Quitar acceso');
select pg_temp.check(exists (select 1 from event_roles where user_id = :'vende' and event_id = :'ev'), 'con ventas el rol sigue');
select pg_temp.check(pg_temp.err(format('select owner_remove_team_member(%L,%L)', :'ev', :'owner')) like '%vos%', 'no te podés quitar a vos');
select set_config('request.jwt.claim.sub', :'cajero', true);
select pg_temp.check(pg_temp.err(format('select owner_remove_team_member(%L,%L)', :'ev', :'owner2')) like '%Solo un dueño%', 'otro rol no puede quitar del equipo');
reset role;
select pg_temp.check(exists (select 1 from audit_log where action = 'equipo.quitado' and entity_id = :'puerta2'), 'quitar del equipo queda auditado');

-- Nunca el último dueño (borrando)
update event_roles set active = false where user_id = :'owner2' and event_id = :'ev';
select pg_temp.check(pg_temp.err(format('delete from event_roles where user_id = %L and event_id = %L and role = %L', :'owner', :'ev', 'owner'))
  like '%al menos un dueño%', 'no se puede borrar al último dueño activo');
update event_roles set active = true where user_id = :'owner2' and event_id = :'ev';
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((owner_remove_team_member(:'ev', :'owner2') -> 'roles') ? 'owner', 'con otro dueño activo, un dueño sin historial sí se puede quitar');
reset role;

-- El borrado no vuelve por el equipo compartido: otra fecha abierta y un cambio en ella
insert into events (id, name, starts_at, venue, capacity, status) values ('e0c00000-0000-4000-8000-000000000002', 'Otra fecha', now() + interval '40 days', 'Sucht', 300, 'en_venta');
insert into event_roles (user_id, event_id, role) values (:'puerta2', 'e0c00000-0000-4000-8000-000000000002', 'puerta');
update event_roles set active = false where user_id = :'puerta2' and event_id = 'e0c00000-0000-4000-8000-000000000002';
update event_roles set active = true where user_id = :'puerta2' and event_id = 'e0c00000-0000-4000-8000-000000000002';
select pg_temp.check(not exists (select 1 from event_roles where user_id = :'puerta2' and event_id = :'ev'),
  'un cambio en otra fecha no vuelve a copiar a quien se quitó de esta');
select pg_temp.check(exists (select 1 from event_roles where user_id = :'puerta2' and event_id = 'e0c00000-0000-4000-8000-000000000002' and active),
  'en la otra fecha sigue igual');
-- Volver a sumarlo a mano en esta fecha sí funciona (y la marca se va)
insert into event_roles (user_id, event_id, role) values (:'puerta2', :'ev', 'puerta');
select pg_temp.check(not exists (select 1 from private.team_removed where user_id = :'puerta2' and event_id = :'ev'), 'sumarlo de nuevo a mano saca la marca');

-- ===== Cancelar invitación =====
insert into event_invitations (event_id, email, name, role, created_by) values (:'ev', 'pendiente@example.test', 'Pendiente', 'rrpp', :'owner') returning id as inv \gset
insert into event_invitations (event_id, email, name, role, created_by) values (:'ev', 'pendiente2@example.test', 'Pendiente 2', 'puerta', :'owner') returning id as inv2 \gset
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('delete from event_invitations where id = %L', :'inv2')) like '%permission denied%', 'el DELETE directo ya no anda');
select owner_cancel_invitation(:'inv');
select set_config('request.jwt.claim.sub', :'cajero', true);
select pg_temp.check(pg_temp.err(format('select owner_cancel_invitation(%L)', :'inv2')) like '%Solo un dueño%', 'otro rol no cancela invitaciones');
reset role;
select pg_temp.check(not exists (select 1 from event_invitations where id = :'inv'), 'cancelar invitación la borra');
select pg_temp.check(exists (select 1 from audit_log where action = 'invitacion.cancelada' and entity_id = :'inv'), 'cancelar invitación queda auditado');

-- ===== Borrar una cuenta =====
-- Compra en una fecha que ya pasó, con entrada a su nombre, un mail, un pedido de arrepentimiento resuelto y su DNI en la lista
insert into events (id, name, starts_at, venue, capacity, status) values (:'past', 'Fecha vieja', now() - interval '20 days', 'Sucht', 300, 'finalizado');
insert into ticket_types (id, event_id, name, kind, people_per_unit, bar_credit) values ('70c00000-0000-4000-8000-000000000001', :'past', 'General vieja', 'general', 1, 0);
insert into batches (id, ticket_type_id, name, price, quota) values ('b0c00000-0000-4000-8000-0000000000b1', '70c00000-0000-4000-8000-000000000001', 'Única', 1000, 100);
insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, pay_method)
  values ('0c000000-0000-4000-8000-000000000001', :'past', :'compra', 'Comprador Real', '30111444', 'compra@example.test', 'online', 'pagada', 1000, 1000, :'compra', 'mp');
insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price)
  values ('0c000000-0000-4000-8000-000000000001', 'b0c00000-0000-4000-8000-0000000000b1', '70c00000-0000-4000-8000-000000000001', 1, 1000);
insert into tickets (id, order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email, status)
  values ('7c000000-0000-4000-8000-000000000001', '0c000000-0000-4000-8000-000000000001', :'past', '70c00000-0000-4000-8000-000000000001',
          'b0c00000-0000-4000-8000-0000000000b1', :'compra', 'Comprador Real', '30111444', 'compra@example.test', 'usada');
insert into checkins (event_id, ticket_id, direction, gate, device_id, scanned_by) values (:'past', '7c000000-0000-4000-8000-000000000001', 'in', 'A', 'd1', :'compra');
insert into qr_scans (event_id, place, action, ok, ticket_id, holder_name, holder_dni) values (:'past', 'puerta', 'ingreso', true, '7c000000-0000-4000-8000-000000000001', 'Comprador Real', '30111444');
insert into regret_requests (code, event_id, name, dni, email, order_id, in_term, status)
  values ('ARR-T1', :'past', 'Comprador Real', '30111444', 'compra@example.test', '0c000000-0000-4000-8000-000000000001', true, 'resuelto');
insert into audit_log (event_id, action, entity, entity_id, detail) values (:'past', 'prueba', 'orders', '0c000000-0000-4000-8000-000000000001', '{"mail":"compra@example.test","dni":"30111444","monto":30111444}');

set role authenticated;
select set_config('request.jwt.claim.sub', :'compra', true);
select pg_temp.check(pg_temp.err(format('select anonymize_and_detach_user(%L,%L)', :'compra', :'compra')) like '%permission denied%', 'authenticated no puede llamar la función pública');
select pg_temp.check(pg_temp.err(format('select private.anonymize_and_detach_user(%L,%L,null)', :'compra', :'compra')) like '%permission denied%', 'authenticated no puede llamar la función privada');
select pg_temp.check((owner_account_deletable(:'compra') ->> 'deletable')::boolean, 'la propia persona ve que puede borrar su cuenta');
select pg_temp.check(pg_temp.err(format('select owner_account_deletable(%L)', :'futuro')) like '%Solo un dueño%', 'un cliente no consulta cuentas ajenas');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((owner_account_deletable(:'owner') -> 'reasons') @> '[{"code":"dueno"}]', 'el dueño consulta y ve que un dueño no se puede borrar');
reset role;
set role anon;
select pg_temp.check(pg_temp.err(format('select anonymize_and_detach_user(%L,null)', :'compra')) like '%permission denied%', 'anon no puede llamarla');
reset role;

set role service_role;
select pg_temp.check(pg_temp.err(format('select anonymize_and_detach_user(%L,%L)', :'compra', :'cajero')) like '%Solo un dueño%', 'otra persona que no es dueña no puede borrar cuentas ajenas');
select pg_temp.check((anonymize_and_detach_user(:'compra', :'owner', :'ev') ->> 'ok')::boolean, 'service role borra los datos de un comprador');
reset role;
select pg_temp.check((select buyer_name = 'Cuenta eliminada' and buyer_dni = '0' and buyer_email like 'eliminado+%@invalid' and buyer_id = :'ph' and created_by = :'ph'
                        from orders where id = '0c000000-0000-4000-8000-000000000001'), 'la compra sigue, anónima y apuntando a Cuenta eliminada');
select pg_temp.check((select total = 1000 and status = 'pagada' from orders where id = '0c000000-0000-4000-8000-000000000001'), 'la plata de la compra no cambia');
select pg_temp.check((select holder_name = 'Cuenta eliminada' and holder_dni = '0' and owner_id = :'ph' from tickets where id = '7c000000-0000-4000-8000-000000000001'),
  'la entrada sigue, anónima y apuntando a Cuenta eliminada');
select pg_temp.check((select scanned_by = :'ph' from checkins where ticket_id = '7c000000-0000-4000-8000-000000000001'), 'el ingreso se reapunta');
select pg_temp.check((select holder_name = 'Cuenta eliminada' and holder_dni = '0' from qr_scans where ticket_id = '7c000000-0000-4000-8000-000000000001'), 'el escaneo queda sin nombre ni DNI');
select pg_temp.check((select name = 'Cuenta eliminada' and dni = '0' and email like 'eliminado+%' from regret_requests where code = 'ARR-T1'), 'el arrepentimiento queda anónimo');
select pg_temp.check((select detail::text not like '%compra@example.test%' and detail::text not like '%"30111444"%' and (detail->>'monto')::int = 30111444
                        from audit_log where action = 'prueba' and event_id = :'past'), 'el historial pierde mail y DNI pero no los números');
select pg_temp.check((select name = 'Cuenta eliminada' and dni = '' and phone is null and email like 'eliminado+%' from profiles where id = :'compra'), 'el perfil queda sin datos');
select pg_temp.check((select detail::text not like '%compra@%' and detail::text not like '%Comprador%' and actor_id = :'owner'
                        from audit_log where action = 'cuenta.borrada' and entity_id = :'compra'), 'queda auditado cuenta.borrada sin datos personales');
select pg_temp.check(not exists (select 1 from mail_outbox where to_email = 'compra@example.test' and status = 'pendiente'), 'no quedan mails pendientes a su dirección');
-- Después, el login (y el perfil por cascade) se pueden borrar
delete from auth.users where id = :'compra';
select pg_temp.check(not exists (select 1 from profiles where id = :'compra'), 'el perfil se borra después');
select pg_temp.check(exists (select 1 from orders where id = '0c000000-0000-4000-8000-000000000001')
                     and exists (select 1 from tickets where id = '7c000000-0000-4000-8000-000000000001'), 'las compras y entradas siguen existiendo');

-- Lo que impide borrar
select pg_temp.check(pg_temp.err(format('select private.anonymize_and_detach_user(%L,%L,null)', :'owner', :'owner')) like '%dueño%', 'un dueño no se puede borrar');
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'cajero', 'Barra 1', 0, gen_random_uuid());
select pg_temp.check(pg_temp.err(format('select private.anonymize_and_detach_user(%L,%L,null)', :'cajero', :'owner')) like '%caja de barra abierta%', 'con caja abierta no se puede');
select pg_temp.check(pg_temp.err(format('select private.anonymize_and_detach_user(%L,%L,null)', :'vende', :'owner')) like '%comisiones%', 'con comisiones sin liquidar no se puede');
insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, pay_method)
  values ('0c000000-0000-4000-8000-000000000002', :'ev', :'futuro', 'Va Al Futuro', '30111777', 'futuro@example.test', 'online', 'pagada', 1000, 1000, :'futuro', 'mp');
insert into tickets (order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email, status)
  values ('0c000000-0000-4000-8000-000000000002', :'ev', '70000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', :'futuro', 'Va Al Futuro', '30111777', 'futuro@example.test', 'valida');
select pg_temp.check(pg_temp.err(format('select private.anonymize_and_detach_user(%L,%L,null)', :'futuro', :'futuro')) like '%entradas para una fecha que todavía no pasó%',
  'con entradas válidas para una fecha que no pasó no se puede');
select pg_temp.check(pg_temp.err(format('select private.anonymize_and_detach_user(%L,%L,null)', :'ph', :'owner')) like '%guarda lo borrado%', 'la cuenta "Cuenta eliminada" no se borra');

-- Un staff con caja cerrada y escaneos: todo se reapunta (las guardas lo dejan solo para esto)
update bar_shifts set closed_at = now(), counted_cash = 0, expected_cash = 0, difference = 0, cash_sales = 0, withdrawals = 0 where user_id = :'cajero';
insert into bar_stock_counts (event_id, product_id, kind, qty, "by")
  select :'ev', p.id, 'apertura', 1, :'cajero' from bar_products p where p.event_id = :'ev' limit 1;
select pg_temp.check(pg_temp.err(format('update bar_shifts set user_id = %L where user_id = %L', :'ph', :'cajero')) like '%no se modifican%', 'fuera del borrado, la caja sigue sin poder cambiarse');
select pg_temp.check((private.anonymize_and_detach_user(:'cajero', :'owner', null) ->> 'ok')::boolean, 'staff con caja cerrada se puede borrar');
select pg_temp.check((select user_id = :'ph' from bar_shifts where station = 'Barra 1' and event_id = :'ev' order by opened_at desc limit 1), 'su caja queda a nombre de Cuenta eliminada');
select pg_temp.check(not exists (select 1 from bar_stock_counts where "by" = :'cajero'), 'sus conteos de inventario se reapuntan');
delete from auth.users where id = :'cajero';
select pg_temp.check(not exists (select 1 from profiles where id = :'cajero'), 'el perfil del cajero se borra después');

-- Borrar una fecha entera sigue andando con el último dueño adentro (sus roles se van con ella)
insert into events (id, name, starts_at, venue, capacity, status) values ('e0c00000-0000-4000-8000-000000000003', 'Para borrar', now() + interval '50 days', 'Sucht', 300, 'borrador');
insert into event_roles (user_id, event_id, role) values (:'owner', 'e0c00000-0000-4000-8000-000000000003', 'owner');
delete from events where id = 'e0c00000-0000-4000-8000-000000000003';
select pg_temp.check(not exists (select 1 from event_roles where event_id = 'e0c00000-0000-4000-8000-000000000003'), 'borrar la fecha se lleva sus roles');
rollback;

-- ===== Revisión de seguridad: solo se toca lo que es de la cuenta =====
\set atk 'b0c00000-0000-4000-8000-0000000000a1'
\set vic 'b0c00000-0000-4000-8000-0000000000a2'
\set pub 'b0c00000-0000-4000-8000-0000000000a3'
begin;
update events set status = 'en_venta', starts_at = now() + interval '30 days' where id = :'ev';
insert into events (id, name, starts_at, venue, capacity, status) values (:'past', 'Fecha vieja', now() - interval '20 days', 'Sucht', 300, 'finalizado');
insert into ticket_types (id, event_id, name, kind, people_per_unit, bar_credit) values ('70c00000-0000-4000-8000-000000000001', :'past', 'General vieja', 'general', 1, 0);
insert into batches (id, ticket_type_id, name, price, quota) values ('b0c00000-0000-4000-8000-0000000000b1', '70c00000-0000-4000-8000-000000000001', 'Única', 1000, 100);
insert into auth.users (id, email, raw_user_meta_data) values
  (:'atk', 'atacante@example.test', '{"name":"Atacante","dni":"20000001"}'),
  (:'vic', 'victima@example.test', '{"name":"Victoria Real","dni":"30222333"}'),
  (:'pub', 'publica@example.test', '{"name":"La Pública","dni":"30444555"}');
-- La víctima: compra, entrada, escaneo, arrepentimiento pendiente, lugar en una lista futura, historial
insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, pay_method)
  values ('0c000000-0000-4000-8000-0000000000a2', :'past', :'vic', 'Victoria Real', '30222333', 'victima@example.test', 'online', 'pagada', 1000, 1000, :'vic', 'mp');
insert into tickets (id, order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email, status)
  values ('7c000000-0000-4000-8000-0000000000a2', '0c000000-0000-4000-8000-0000000000a2', :'past', '70c00000-0000-4000-8000-000000000001',
          'b0c00000-0000-4000-8000-0000000000b1', :'vic', 'Victoria Real', '30222333', 'victima@example.test', 'usada');
insert into qr_scans (event_id, place, action, ok, ticket_id, holder_name, holder_dni) values (:'past', 'puerta', 'ingreso', true, '7c000000-0000-4000-8000-0000000000a2', 'Victoria Real', '30222333');
insert into regret_requests (code, event_id, name, dni, email, order_id, in_term, status)
  values ('ARR-VIC', :'past', 'Victoria Real', '30222333', 'victima@example.test', '0c000000-0000-4000-8000-0000000000a2', true, 'pendiente');
-- Un arrepentimiento que alguien cargó con el mail del atacante pero sobre la compra de la víctima: tampoco se toca
insert into regret_requests (code, event_id, name, dni, email, in_term, status)
  values ('ARR-SUELTO', :'past', 'Victoria Real', '30222333', 'atacante@example.test', true, 'pendiente');
insert into guest_list (event_id, promoter_id, name, dni, kind) values (:'ev', :'owner', 'Victoria Real', '30222333', 'free');
insert into audit_log (event_id, action, entity, detail) values
  (:'past', 'prueba.ajena', 'orders', '{"estado":"pagada","medio":"efectivo","nombre":"Victoria Real","dni":"30222333","caja":"Barra 1"}');
-- El atacante pone en su perfil el nombre y el DNI de la víctima (puede: grant update (name, dni))
update profiles set name = 'Victoria Real', dni = '30222333' where id = :'atk';
-- Lo suyo: una mesa con un lugar sin dueño (invitado de mesa) y una venta en efectivo que una pública cargó con su mail
insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, pay_method, mp_payment_id)
  values ('0c000000-0000-4000-8000-0000000000a1', :'past', :'atk', 'Atacante', '20000001', 'atacante@example.test', 'online', 'pagada', 1000, 1000, :'atk', 'mp', 'MP-ATK-1');
insert into tickets (id, order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email, status, seat_role)
  values ('7c000000-0000-4000-8000-0000000000a1', '0c000000-0000-4000-8000-0000000000a1', :'past', '70c00000-0000-4000-8000-000000000001',
          'b0c00000-0000-4000-8000-0000000000b1', null, 'Amigo De Mesa', '41000111', 'amigo@example.test', 'valida', 'invitado');
insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, pay_method)
  values ('0c000000-0000-4000-8000-0000000000a3', :'past', :'pub', 'Atacante', '20000001', 'atacante@example.test', 'efectivo', 'pagada', 1000, 1000, :'pub', 'efectivo');
insert into mp_payments (id, event_id, status, amount, payer_name, payer_email, detail)
  values ('MP-ATK-1', :'past', 'approved', 1000, 'Atacante Pagador', 'otro-mail@example.test',
          '{"id":"MP-ATK-1","status":"approved","payer":{"first_name":"Atacante","email":"otro-mail@example.test"},"point_of_interaction":{"transaction_data":{"bank_info":{"payer":{"long_name":"Atacante Pagador"},"collector":{"account_id":1}}}}}');
insert into inbound_emails (event_id, provider_id, sender, subject, text_body, html_body, received_at) values
  (:'past', 'in-atk', 'Atacante <Atacante@Example.test>', 'Mi comprobante', 'Hola, soy el atacante, DNI 20000001', '<p>hola</p>', now()),
  (:'past', 'in-otro', 'Otra Persona <otra@example.test>', 'Consulta', 'Hola', null, now());
insert into audit_log (event_id, actor_id, action, entity, entity_id, detail) values
  (:'past', :'atk', 'prueba.propia', 'orders', '0c000000-0000-4000-8000-0000000000a1', '{"mail":"atacante@example.test","estado":"pagada","dni":"20000001"}');

select pg_temp.check((private.anonymize_and_detach_user(:'atk', :'atk', null) ->> 'ok')::boolean, 'el atacante borra su cuenta');
-- La víctima no pierde nada
select pg_temp.check((select buyer_name = 'Victoria Real' and buyer_dni = '30222333' and buyer_email = 'victima@example.test' and buyer_id = :'vic'
                        from orders where id = '0c000000-0000-4000-8000-0000000000a2'), 'mismo DNI y nombre: la compra de otra persona no se toca');
select pg_temp.check((select holder_name = 'Victoria Real' and holder_dni = '30222333' and owner_id = :'vic' from tickets where id = '7c000000-0000-4000-8000-0000000000a2'),
  'mismo DNI y nombre: la entrada de otra persona no se toca');
select pg_temp.check((select holder_name = 'Victoria Real' and holder_dni = '30222333' from qr_scans where ticket_id = '7c000000-0000-4000-8000-0000000000a2'), 'su escaneo no se toca');
select pg_temp.check((select count(*) = 2 from regret_requests where code in ('ARR-VIC', 'ARR-SUELTO') and name = 'Victoria Real' and dni = '30222333'),
  'los arrepentimientos de otra persona (aunque tengan el mail del que se borra) no se tocan');
select pg_temp.check(exists (select 1 from guest_list where event_id = :'ev' and dni = '30222333' and name = 'Victoria Real'), 'la lista de invitados no se toca');
select pg_temp.check((select detail = '{"estado":"pagada","medio":"efectivo","nombre":"Victoria Real","dni":"30222333","caja":"Barra 1"}'::jsonb
                        from audit_log where action = 'prueba.ajena'), 'el historial ajeno (con "pagada") no cambia');
-- Lo suyo sí
select pg_temp.check((select detail ->> 'mail' = 'Cuenta eliminada' and detail ->> 'dni' = 'Cuenta eliminada' and detail ->> 'estado' = 'pagada'
                        from audit_log where action = 'prueba.propia'), 'su historial pierde su mail y su DNI, no el estado');
select pg_temp.check((select buyer_name = 'Cuenta eliminada' and buyer_email like 'eliminado+%' and buyer_id = :'pub'
                        from orders where id = '0c000000-0000-4000-8000-0000000000a3'), 'la venta en efectivo con su mail queda anónima y sigue a nombre de la pública');
select pg_temp.check((select holder_name = 'Cuenta eliminada' and owner_id is null from tickets where id = '7c000000-0000-4000-8000-0000000000a1'),
  'el lugar de mesa sin dueño queda anónimo y sin dueño (no se le vuelve a colgar al perfil)');
select pg_temp.check((select payer_name = 'Cuenta eliminada' and payer_email like 'eliminado+%' and not detail ? 'payer'
                        and detail #> '{point_of_interaction,transaction_data,bank_info,payer}' is null
                        and detail #> '{point_of_interaction,transaction_data,bank_info,collector}' is not null and detail ->> 'status' = 'approved'
                        from mp_payments where id = 'MP-ATK-1'), 'el pago de MP de su compra queda sin pagador');
select pg_temp.check((select sender like 'eliminado+%' and text_body = '' and html_body is null from inbound_emails where provider_id = 'in-atk'), 'sus mails recibidos quedan sin remitente ni texto');
select pg_temp.check((select sender = 'Otra Persona <otra@example.test>' and text_body = 'Hola' from inbound_emails where provider_id = 'in-otro'), 'los mails de otros no se tocan');
-- Y el login se puede borrar (nada volvió a apuntar al perfil)
delete from auth.users where id = :'atk';
select pg_temp.check(not exists (select 1 from profiles where id = :'atk'), 'el login se borra después: nada quedó colgado del perfil');
-- Reintentar sobre una cuenta ya anonimizada (si falló el último paso) anda igual
select pg_temp.check((private.anonymize_and_detach_user(:'pub', :'owner', null) ->> 'ok')::boolean, 'otra cuenta sin frenos se borra');
select pg_temp.check((private.anonymize_and_detach_user(:'pub', :'owner', null) ->> 'ok')::boolean, 'reintentar el mismo borrado anda (idempotente)');
-- Una fecha con mails recibidos (pueden ser comprobantes) no se puede borrar
insert into events (id, name, starts_at, venue, capacity, status) values ('e0c00000-0000-4000-8000-000000000004', 'Con mails', now() + interval '60 days', 'Sucht', 300, 'borrador');
insert into inbound_emails (event_id, provider_id, sender, received_at) values ('e0c00000-0000-4000-8000-000000000004', 'in-fecha', 'x@example.test', now());
select pg_temp.check(private.event_delete_block('e0c00000-0000-4000-8000-000000000004') like '%mail recibido%', 'una fecha con mails recibidos no se borra');
rollback;
\echo 'OK: quitar del equipo, cancelar invitación y borrar cuentas (anónimas, auditadas, con sus frenos)'
