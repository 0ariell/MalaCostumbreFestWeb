\ir _viejas_abrir.sql
-- Pruebas de efectivo_y_listas.sql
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
-- Plan 14: la venta en efectivo de entradas está apagada para el equipo; acá se prueba la función por si se reactiva.
grant execute on function public.cash_sale(uuid, uuid, int, jsonb) to authenticated;
update events set capacity = 400 where id = :'ev';
update promoters set cash_limit = 200000, guest_quota = 3 where user_id = '00000000-0000-0000-0000-000000000004';
update batches set quota = quota + 20 where ticket_type_id = '70000000-0000-0000-0000-000000000002';

\echo '50. Venta en efectivo a alguien sin cuenta: la reclama al registrarse'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err(format('select cash_sale(%L, %L, 1, %L::jsonb)', :'ev', '70000000-0000-0000-0000-000000000002', '{"name":"Nuevo Cash","dni":"40555666","email":"nuevo@cash.com"}')) like '%Sin permiso%', 'un cliente no vende');
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select pg_temp.check(pg_temp.err(format('select cash_sale(%L, %L, 1, %L::jsonb)', :'ev', '70000000-0000-0000-0000-000000000002', '{"name":"Nuevo Cash","dni":"12","email":"nuevo@cash.com"}')) like 'Revisá el DNI%', 'DNI inválido');
select cash_sale(:'ev', '70000000-0000-0000-0000-000000000002', 2, '{"name":"Nuevo Cash","dni":"40.555.666","email":"Nuevo@Cash.com"}') as o \gset
reset role;
select pg_temp.check((select status from orders where id = :'o') = 'pagada', 'venta pagada');
select pg_temp.check((select count(*) from tickets where order_id = :'o' and owner_id is null and holder_email = 'nuevo@cash.com') = 2, 'entradas a su nombre, esperando su cuenta');
select pg_temp.check((select amount from cash_ledger where order_id = :'o') = (select total from orders where id = :'o'), 'suma a la caja de la pública');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c5', 'nuevo@cash.com');
insert into profiles (id, name, email) values ('00000000-0000-0000-0000-0000000000c5', 'Nuevo Cash', 'nuevo@cash.com') on conflict (id) do nothing;
select pg_temp.check((select count(*) from tickets where order_id = :'o' and owner_id = '00000000-0000-0000-0000-0000000000c5') = 2, 'al registrarse ve sus entradas');
select pg_temp.check((select buyer_id from orders where id = :'o') = '00000000-0000-0000-0000-0000000000c5', 'y su compra');

\echo '51. Tope de efectivo y rendición'
update promoters set cash_limit = 1 where user_id = '00000000-0000-0000-0000-000000000004';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select pg_temp.check(pg_temp.err(format('select cash_sale(%L, %L, 1, %L::jsonb)', :'ev', '70000000-0000-0000-0000-000000000002', '{"name":"Otro Cash","dni":"40555777","email":"otro@cash.com"}')) like 'Superás tu tope%', 'tope de efectivo');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select receive_cash(:'ev', '00000000-0000-0000-0000-000000000004', 1000);
reset role;
select id as rend from cash_ledger where promoter_id = '00000000-0000-0000-0000-000000000004' and kind = 'rendicion' order by at desc limit 1 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select reconcile_cash(:'rend');
reset role;
select pg_temp.check((select reconciled from cash_ledger where id = :'rend'), 'el dueño concilia la rendición');
update promoters set cash_limit = 200000 where user_id = '00000000-0000-0000-0000-000000000004';

\echo '52. Listas de invitados: cupo, duplicados, baja lógica e ingreso en puerta'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select add_guest(:'ev', 'Invitada Uno', '40.111.000', 'free') as g1 \gset
select pg_temp.check(pg_temp.err(format('select add_guest(%L, %L, %L, %L)', :'ev', 'Otra Persona', '40111000', 'free')) like 'Esa persona ya está%', 'no se repite el DNI');
select remove_guest(:'g1');
select add_guest(:'ev', 'Invitada Uno', '40111000', 'descuento') as g1b \gset
select pg_temp.check(:'g1b' = :'g1', 'volver a agregarla reactiva la misma fila');
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.check(exists (select 1 from door_guests(:'ev') where guest_id = :'g1'), 'la puerta la ve');
select pg_temp.check((guest_admit(:'g1', 'Puerta 1', '2026-11-21T03:30:00Z')->>'ok')::boolean, 'ingresa 00:30');
select pg_temp.check(guest_admit(:'g1', 'Puerta 1')->>'reason' = 'usada', 'una sola vez');
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select add_guest(:'ev', 'Llega Tarde', '40222000', 'free') as g2 \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.check(guest_admit(:'g2', 'Puerta 1', '2026-11-21T05:00:00Z')->>'reason' = 'fuera_de_horario', 'free hasta 01:30: a las 02:00 no');
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select pg_temp.check(pg_temp.err(format('select remove_guest(%L)', :'g1')) like 'Ya ingresó%', 'no se saca a quien ya entró');
reset role;
\echo 'OK: efectivo, caja y listas'
\echo '53. Anular una venta en efectivo cargada por error'
update promoters set cash_limit = 200000 where user_id = '00000000-0000-0000-0000-000000000004';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select cash_sale(:'ev', '70000000-0000-0000-0000-000000000002', 1, '{"name":"Error Carga","dni":"40777888","email":"error@cash.com"}') as ov \gset
select pg_temp.check(pg_temp.err(format('select cash_void(%L)', :'ov')) like '%Sin permiso%', 'la pública no anula sola');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select cash_void(:'ov');
reset role;
select pg_temp.check((select status from orders where id = :'ov') = 'anulada', 'venta anulada');
select pg_temp.check(not exists (select 1 from tickets where order_id = :'ov' and status <> 'anulada'), 'entradas anuladas');
select pg_temp.check((select sum(amount) from cash_ledger where order_id = :'ov') = 0, 'la caja de la pública vuelve a cero por esa venta');
\echo 'OK: anular efectivo'
revoke execute on function public.cash_sale(uuid, uuid, int, jsonb) from authenticated;
\ir _viejas_cerrar.sql
