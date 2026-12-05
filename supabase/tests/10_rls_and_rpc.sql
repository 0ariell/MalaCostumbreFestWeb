-- Pruebas de la migración: permisos (RLS) y reglas de negocio de las RPC.
-- Correr con: scripts/test-db.sh  (levanta un Postgres local, aplica la migración y esto)
\set ON_ERROR_STOP on
\set QUIET on

-- Solo laboratorio descartable: la producción mantiene estas RPC sin permisos.
-- Habilitación local para verificar internamente las reglas pendientes.
grant execute on function create_order(uuid,jsonb,jsonb,text,text), cash_sale(uuid,uuid,int,jsonb),
receive_cash(uuid,uuid,int), reconcile_cash(uuid), add_guest(uuid,text,text,guest_kind),
check_in(uuid,text,text,boolean,timestamptz), door_offline_list(uuid),
bar_charge(uuid,uuid,jsonb,text,text), transfer_ticket(uuid,text,text,text) to authenticated;
-- Usuarios de prueba
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@t'), ('00000000-0000-0000-0000-000000000002', 'org@t'),
  ('00000000-0000-0000-0000-000000000003', 'rrppa@t'), ('00000000-0000-0000-0000-000000000004', 'rrppb@t'),
  ('00000000-0000-0000-0000-000000000005', 'puerta@t'), ('00000000-0000-0000-0000-000000000006', 'barra@t'),
  ('00000000-0000-0000-0000-000000000007', 'cliente@t'), ('00000000-0000-0000-0000-000000000008', 'otro@t');
insert into profiles (id, name, email, dni)
select id, split_part(email, '@', 1), email, '4000000' || right(id::text, 1) from auth.users on conflict (id) do update set dni = excluded.dni;

insert into events (id, name, starts_at, venue, capacity, status)
values ('e0000000-0000-0000-0000-000000000001', 'Mala Costumbre', now() + interval '30 days', 'Sucht', 400, 'en_venta');
\set ev '\'e0000000-0000-0000-0000-000000000001\''

insert into event_roles (user_id, event_id, role, parent_id) values
  ('00000000-0000-0000-0000-000000000001', :ev, 'owner', null),
  ('00000000-0000-0000-0000-000000000002', :ev, 'organizador', null),
  ('00000000-0000-0000-0000-000000000003', :ev, 'rrpp', '00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000004', :ev, 'rrpp', null),
  ('00000000-0000-0000-0000-000000000005', :ev, 'puerta', null),
  ('00000000-0000-0000-0000-000000000006', :ev, 'barra', null),
  ('00000000-0000-0000-0000-000000000007', :ev, 'cliente', null);
insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell) values
  ('00000000-0000-0000-0000-000000000003', :ev, 'RRPPA', 'rrppa', 2, 25000, true),
  ('00000000-0000-0000-0000-000000000004', :ev, 'RRPPB', 'rrppb', 2, 25000, true);

insert into ticket_types (id, event_id, name, kind, people_per_unit, bar_credit, sort_order) values
  ('70000000-0000-0000-0000-000000000001', :ev, 'General', 'general', 1, 0, 1),
  ('70000000-0000-0000-0000-000000000002', :ev, 'Entrada + Barra', 'barra', 1, 10000, 2);
insert into batches (id, ticket_type_id, name, sort_order, price, quota) values
  ('b0000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', 'Preventa 1', 1, 8000, 3),
  ('b0000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000001', 'Preventa 2', 2, 10000, 100),
  ('b0000000-0000-0000-0000-000000000003', '70000000-0000-0000-0000-000000000002', 'Preventa 1', 1, 15000, 10);
insert into bar_products (id, event_id, name, category, price) values
  ('a0000000-0000-0000-0000-000000000001', :ev, 'Fernet', 'tragos', 6000);

-- Helpers: actuar como un usuario y afirmar fuera de bloques DO (donde psql no interpola variables)
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.expect_error(q text, pattern text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FALLÓ: se esperaba un error (%) en: %', pattern, q;
exception when others then
  if sqlerrm like 'FALLÓ%' or sqlerrm not like pattern then raise; end if;
end $$;
-- Helper: actuar como un usuario
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;

-- ---------------------------------------------------------------------------
\echo '1. Compra online: reserva, pago confirmado por webhook y emisión'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select create_order(:ev, '[{"ticket_type_id":"70000000-0000-0000-0000-000000000001","quantity":2},{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]',
                    '{"name":"Cliente","dni":"40000007","email":"cliente@test.com"}', 'rrppa', null) as order_id \gset
reset role;
do $$ begin
  assert (select reserved from batches where id = 'b0000000-0000-0000-0000-000000000001') = 2, 'reserva';
end $$;
-- El navegador NO puede confirmar pagos
set role authenticated;
do $$ begin
  perform confirm_payment((select id from orders limit 1), 'x', true);
  raise exception 'debió fallar';
exception when insufficient_privilege then null; end $$;
reset role;
select confirm_payment(:'order_id', 'MP-1', true);
select confirm_payment(:'order_id', 'MP-1', true);   -- webhook repetido: idempotente
do $$ begin
  assert (select count(*) from tickets) = 3, 'se emiten 3 entradas (idempotente)';
  assert (select sold from batches where id = 'b0000000-0000-0000-0000-000000000001') = 2, 'vendidas';
  assert (select reserved from batches where id = 'b0000000-0000-0000-0000-000000000001') = 0, 'reserva liberada';
  assert (select count(*) from wallets) = 1, 'billetera para Entrada + Barra';
  assert (select promoter_id from orders limit 1) = '00000000-0000-0000-0000-000000000003', 'atribución a la pública';
end $$;

\echo '2. No se puede sobrevender: la Preventa 1 tiene 1 lugar, pasa a Preventa 2'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select create_order(:ev, '[{"ticket_type_id":"70000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Otro","dni":"40000008","email":"otro@test.com"}') as o2 \gset
select create_order(:ev, '[{"ticket_type_id":"70000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Otro","dni":"40000008","email":"otro@test.com"}') as o3 \gset
reset role;
do $$ begin
  assert (select batch_id from order_items oi join orders o on o.id = oi.order_id order by o.created_at desc, oi.batch_id desc limit 1) = 'b0000000-0000-0000-0000-000000000002', 'tanda siguiente';
end $$;
do $$ begin
  update batches set sold = 99 where id = 'b0000000-0000-0000-0000-000000000001';
  raise exception 'debió fallar';
exception when check_violation then null; end $$;

\echo '3. RLS: cada uno ve lo suyo'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin assert (select count(*) from tickets) = 3, 'cliente ve sus 3 entradas'; end $$;
do $$ begin perform 1 from ticket_secrets limit 1; raise exception 'debió fallar';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
do $$ begin assert (select count(*) from tickets) = 0, 'otro cliente no ve entradas ajenas (todavía no pagó)'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select count(*) from orders) = 1, 'rrpp A ve su venta'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
do $$ begin assert (select count(*) from orders) = 0, 'rrpp B no ve ventas de A'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin assert (select count(*) from orders) = 1, 'organizador ve las de su equipo'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
do $$ begin assert (select count(*) from orders) = 0, 'puerta no ve ventas'; end $$;
do $$ begin assert (select count(*) from audit_log) = 0, 'puerta no ve auditoría'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from orders) = 3, 'owner ve todo'; end $$;
do $$ begin
  delete from audit_log;
  if (select count(*) from audit_log) = 0 then raise exception 'la auditoría no se debe poder borrar'; end if;
exception when insufficient_privilege then null; end $$;
-- Una pública no puede tocar precios
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
-- (sin permiso de tabla da error; con permiso, RLS no deja tocar ninguna fila: las dos cosas valen)
do $$ declare n int; begin
  update batches set price = 1 where id = 'b0000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'debió fallar'; end if;
exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin assert (select price from batches where id = 'b0000000-0000-0000-0000-000000000002') = 10000, 'rrpp no cambia precios'; end $$;

\echo '4. Efectivo: venta, tope, rendición y conciliación'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select cash_sale(:ev, '70000000-0000-0000-0000-000000000001', 2, '{"name":"Otro","dni":"40000008","email":"otro@test.com"}') as cash_order \gset
do $$ begin
  perform cash_sale('e0000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', 1, '{"name":"Otro","dni":"40000008","email":"otro@test.com"}');
  raise exception 'debió fallar por tope';
exception when others then
  if sqlerrm not like '%tope%' then raise; end if;
end $$;
-- rrpp B no puede recibir rendiciones; el organizador de A sí
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
do $$ begin
  perform receive_cash('e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 1000);
  raise exception 'debió fallar';
exception when insufficient_privilege then if sqlerrm not like '%permiso%' then raise; end if; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select receive_cash(:ev, '00000000-0000-0000-0000-000000000003', 20000);
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select reconcile_cash((select id from cash_ledger where kind = 'rendicion'));
reset role;
do $$ begin
  assert (select reconciled from cash_ledger where kind = 'rendicion'), 'conciliado';
  assert (select count(*) from tickets t join orders o on o.id = t.order_id where o.channel = 'efectivo') = 2, 'entradas emitidas en efectivo';
end $$;

\echo '5. Puerta: un solo ingreso por entrada, blacklist'
select id as t1 from tickets where holder_dni <> '40000008' order by id limit 1 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select (check_in(:'t1', 'Puerta 1', 'dev-1') ->> 'ok')::boolean as first_ok \gset
select check_in(:'t1', 'Puerta 1', 'dev-1') ->> 'reason' as second \gset
reset role;
select pg_temp.check(:'first_ok'::boolean and :'second' = 'usada', 'doble ingreso bloqueado');
insert into blacklist (event_id, dni, name, reason, by) values (:ev, '40000008', 'Otro', 'test', '00000000-0000-0000-0000-000000000001');
select id as tbl from tickets where holder_dni = '40000008' limit 1 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select check_in(:'tbl', 'Puerta 1', 'dev-1') ->> 'reason' as bl \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000006');
select pg_temp.expect_error(format('select check_in(%L, %L, %L)', :'tbl', 'x', 'y'), '%permiso%');
reset role;
select pg_temp.check(:'bl' = 'blacklist', 'blacklist en puerta');

\echo '6. Barra: descuenta saldo y nunca queda negativo'
select id as w1 from wallets limit 1 \gset
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values ('e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', 'Barra 1', 0, gen_random_uuid()); -- cada barman cobra desde su caja abierta
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000006');
select bar_charge(:ev, :'w1', '[{"product_id":"a0000000-0000-0000-0000-000000000001","quantity":3}]', 'efectivo', 'Barra 1') as sale \gset
reset role;
do $$ begin
  assert (select balance from wallets limit 1) = 0, 'saldo en cero';
  assert (select paid_extra from bar_sales limit 1) = 8000, 'diferencia cobrada aparte';
end $$;

\echo '7. Transferencia: cambia el dueño y el secreto del QR'
select s.secret as old_secret from tickets t join ticket_secrets s on s.ticket_id = t.id where owner_id = '00000000-0000-0000-0000-000000000007' and status = 'valida' order by t.id limit 1 \gset
select id as tr_ticket from tickets where owner_id = '00000000-0000-0000-0000-000000000007' and status = 'valida' order by id limit 1 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select transfer_ticket(:'tr_ticket', 'otro@test.com', 'Otro Titular', '40000099');
reset role;
select pg_temp.check(not exists (select 1 from ticket_secrets where secret = :'old_secret'), 'QR viejo inválido');
select pg_temp.check((select holder_dni from tickets where id = :'tr_ticket') = '40000099', 'nuevo titular');

\echo '8. Reservas vencidas se liberan'
update orders set reserved_until = now() - interval '1 minute' where status = 'pendiente';
select expire_reservations() as expired \gset
select pg_temp.check(:expired = 2, 'dos órdenes pendientes expiradas');
select pg_temp.check((select sum(reserved) from batches) = 0, 'cupos liberados');

\echo 'OK: todas las pruebas de base de datos pasaron'
