-- Pruebas de b_negocio_n1.sql (plan 14 · N1)
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set c1 '00000000-0000-0000-0000-0000000000e1'
\set c2 '00000000-0000-0000-0000-0000000000e2'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
-- QR fijo (ventana S) firmado con la clave de la entrada, como lo arma el celular.
create or replace function pg_temp.token(p uuid) returns text language sql security definer set search_path = public, extensions as $$
  select 'MC1.' || p || '.S.' || left(encode(extensions.hmac(p::text || '.S', private.qr_key(s.secret), 'sha256'), 'hex'), 12)
    from ticket_secrets s where s.ticket_id = p;
$$;
grant all on all tables in schema pg_temp to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email) values (:'c1', 'uno@mail.com'), (:'c2', 'dos@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'c1', 'Uno Comprador', 'uno@mail.com'), (:'c2', 'Dos Compradora', 'dos@mail.com') on conflict (id) do nothing;
update events set status = 'en_venta', capacity = 1000, starts_at = now() + interval '30 days',
  settings = settings || '{"sector_capacity":{"comun":900,"vip":5},"transfer_alias":"","transfer_reservation_minutes":120}' where id = :'ev';

insert into ticket_types (id, event_id, name, kind, people_per_unit, bar_credit, max_per_order, sort_order, sector, vip) values
  ('71000000-0000-0000-0000-000000000001', :'ev', 'Entrada N1', 'general', 1, 0, 10, 10, 'comun', false),
  ('71000000-0000-0000-0000-000000000002', :'ev', 'Voucher N1', 'vip', 5, 80000, 2, 11, 'vip', true),
  ('71000000-0000-0000-0000-000000000003', :'ev', 'Premio N1', 'general', 1, 0, 1, 12, 'comun', false);
update ticket_types set sellable = false where id = '71000000-0000-0000-0000-000000000003';
insert into batches (id, ticket_type_id, name, sort_order, price, quota, free, bar_credit, entry_until, max_per_dni) values
  ('b1000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', 'QR gratis', 1, 1, 1, true, null, '02:30', 1),
  ('b1000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', 'Con consumición', 2, 10000, 10, false, 10000, null, null),
  ('b1000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000001', 'Entrada', 3, 10000, 5, false, null, null, null),
  ('b1000000-0000-0000-0000-000000000004', '71000000-0000-0000-0000-000000000002', 'Voucher', 1, 100000, 3, false, null, null, null),
  ('b1000000-0000-0000-0000-000000000005', '71000000-0000-0000-0000-000000000003', 'Premio', 1, 1, 15, true, null, null, null);

\echo '56. Tanda gratis: sin pago, una por persona, y después pasa sola a la paga'
select create_order_for(:'c1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com","vibe":"cornudo"}') as free \gset
select pg_temp.check((select total = 0 and pay_method = 'gratis' and vibe = 'cornudo' and short_code ~ '^MC-[0-9]{5}$' from orders where id = :'free'), 'compra gratis con código corto');
select confirm_free_order(:'free');
select pg_temp.check((select status = 'pagada' from orders where id = :'free'), 'la compra gratis queda confirmada sin pago');
select pg_temp.check(pg_temp.err(format('select confirm_free_order(%L)', :'free')) like 'Esta compra no es gratis%', 'no se confirma dos veces');
select id as freetk from tickets where order_id = :'free' \gset
update batches set quota = 2 where id = 'b1000000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.err(format('select create_order_for(%L, %L, %L, %L)', :'c1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}')) like 'El QR gratis es uno por persona%', 'un QR gratis por persona');
update batches set quota = 1 where id = 'b1000000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.err(format('select create_order_for(%L, %L, %L, %L)', :'c2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000003","quantity":1}]', '{"name":"Dos Compradora","dni":"30200200","email":"dos@mail.com"}')) like 'Tipo de entrada inválido%', 'lo que es solo para regalar no se vende');

\echo '57. Grupo: un QR para 3 personas con saldo compartido'
select create_order_for(:'c2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":3}]', '{"name":"Dos Compradora","dni":"30200200","email":"dos@mail.com","vibe":"infiel"}') as grp \gset
select pg_temp.check((select total = 30000 and pay_method = 'mp' from orders where id = :'grp'), 'gratis agotado: pasa a la tanda con consumición');
select confirm_mp_payment(:'grp', 'MP-N1-1', 'approved', 30000, 'ARS');
select pass_id as lead from tickets where order_id = :'grp' limit 1 \gset
select pg_temp.check((select count(*) = 3 and count(distinct pass_id) = 1 and count(distinct wallet_id) = 1 from tickets where order_id = :'grp'), 'tres entradas, un grupo, un saldo');
select pg_temp.check((select holder_name = 'Dos Compradora' from tickets where id = :'lead'), 'el titular es quien compró');
select pg_temp.check((select w.initial = 30000 from wallets w join tickets t on t.wallet_id = w.id where t.id = :'lead'), 'saldo compartido de 3 × $10.000');

\echo '58. Puerta: el QR del titular hace entrar al grupo de a partes'
set role authenticated;
select pg_temp.as_user(:'door');
select pass_check(pg_temp.token(:'lead'), 'P1', 'cel-1') as r \gset
select pg_temp.check((:'r'::jsonb->>'pending')::boolean and (:'r'::jsonb->>'remaining')::int = 3, 'muestra el grupo sin hacer entrar a nadie');
select pass_check(pg_temp.token(:'lead'), 'P1', 'cel-1', 2) as r \gset
select pg_temp.check((:'r'::jsonb->>'admitted')::int = 2 and (:'r'::jsonb->>'remaining')::int = 1, 'entran 2, queda 1');
reset role;
select pg_temp.check(jsonb_array_length(:'r'::jsonb->'admissions') = 2 and
  (select count(*) = 2 from jsonb_array_elements(:'r'::jsonb->'admissions') a
    join tickets t on t.id = (a->>'ticket_id')::uuid
    join checkins c on c.ticket_id = t.id and c.at = (a->>'at')::timestamptz
    where t.pass_id = :'lead' and t.used_at = (a->>'at')::timestamptz),
  'la respuesta identifica las dos entradas y sus horarios confirmados');
\set first_admissions :r
set role authenticated;
select pg_temp.as_user(:'door');
select pass_admit(:'lead', 5, 'P1', 'cel-2') as r \gset
select pg_temp.check((:'r'::jsonb->>'admitted')::int = 1 and (:'r'::jsonb->>'remaining')::int = 0, 'entra el último (aunque pidan más)');
reset role;
select pg_temp.check(jsonb_array_length(:'r'::jsonb->'admissions') = 1 and
  (select count(*) = 1 from jsonb_array_elements(:'r'::jsonb->'admissions') a
    join tickets t on t.id = (a->>'ticket_id')::uuid
    where t.pass_id = :'lead' and t.used_at = (a->>'at')::timestamptz)
  and not exists (select 1 from jsonb_array_elements(:'r'::jsonb->'admissions') a
    join jsonb_array_elements(:'first_admissions'::jsonb->'admissions') b
      on a->>'ticket_id' = b->>'ticket_id'),
  'el segundo puesto recibe solo el ID restante y nunca duplica uno anterior');
set role authenticated;
select pg_temp.as_user(:'door');
select pass_check(pg_temp.token(:'lead'), 'P1', 'cel-1') as r \gset
select pg_temp.check(:'r'::jsonb->>'reason' = 'usada', 'grupo completo: ya ingresó');
select pg_temp.check((select pass_id = ticket_id and vip = false from door_list_v2(:'ev') where ticket_id = :'lead'), 'la lista sin señal trae el grupo');
reset role;

\echo '59. Hora límite: el QR gratis no entra después de las 02:30'
update events set starts_at = now() - interval '5 hours' where id = :'ev';
update batches set entry_until = to_char((now() - interval '1 hour') at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') where id = 'b1000000-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check((door_admit(:'freetk', 'P1', 'cel-1'))->>'reason' = 'horario', 'fuera de horario');
select pg_temp.check((select deadline < now() from door_list_v2(:'ev') where ticket_id = :'freetk'), 'la lista sin señal trae la hora límite');
reset role;
update events set starts_at = now() + interval '30 days' where id = :'ev';
update batches set entry_until = '02:30' where id = 'b1000000-0000-0000-0000-000000000001';

\echo '60. Tope del VIP aparte del de la sala'
select create_order_for(:'c1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as v1 \gset
select pg_temp.check(pg_temp.err(format('select create_order_for(%L, %L, %L, %L)', :'c2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Dos Compradora","dni":"30200200","email":"dos@mail.com"}')) like 'No quedan lugares en el VIP%', 'el VIP tiene su propio tope');
select confirm_payment(:'v1', null, false);

\echo '61. Transferencia: reserva de 2 horas, aviso del comprador y confirmación del dueño'
select create_order_for(:'c2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Dos Compradora","dni":"30200200","email":"dos@mail.com"}') as tr \gset
select pg_temp.check(pg_temp.err(format('select set_order_transfer(%L)', :'tr')) like '%todavía no está habilitado%', 'sin alias no hay transferencia');
update events set settings = settings || '{"transfer_alias":"mala.costumbre.mp","transfer_holder":"TTF SRL"}' where id = :'ev';
select set_order_transfer(:'tr') as info \gset
select pg_temp.check(:'info'::jsonb->>'alias' = 'mala.costumbre.mp' and (:'info'::jsonb->>'total')::int = 10000, 'devuelve alias, monto y código');
select pg_temp.check((select pay_method = 'transferencia' and reserved_until > now() + interval '110 minutes' from orders where id = :'tr'), 'reserva de 2 horas');
set role authenticated;
select pg_temp.as_user(:'c1');
select pg_temp.check(pg_temp.err(format('select report_transfer(%L)', :'tr')) like 'No encontramos%', 'solo el comprador avisa');
select pg_temp.as_user(:'c2');
select report_transfer(:'tr');
reset role;
update orders set reserved_until = now() - interval '1 minute' where id = :'tr';
select expire_reservations();
select pg_temp.check((select status = 'pendiente' from orders where id = :'tr'), 'avisada: no vence sola');
set role authenticated;
select pg_temp.as_user(:'c2');
select pg_temp.check(pg_temp.err(format('select confirm_transfer(%L)', :'tr')) like 'Solo un dueño%', 'el comprador no confirma');
select pg_temp.as_user(:'owner');
select pg_temp.check(confirm_transfer(:'tr') = 'aprobado', 'el dueño confirma');
reset role;
select pg_temp.check((select status = 'pagada' and mp_payment_id like 'TR-MC-%' from orders where id = :'tr'), 'pagada con referencia de transferencia');
select create_order_for(:'c2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Dos Compradora","dni":"30200200","email":"dos@mail.com"}') as tr2 \gset
select set_order_transfer(:'tr2');
set role authenticated;
select pg_temp.as_user(:'owner');
select reject_transfer(:'tr2');
reset role;
select pg_temp.check((select status = 'expirada' from orders where id = :'tr2'), 'rechazada libera el lugar');

\echo '62. Repartir: parte del grupo pasa a otra persona con su QR'
select create_order_for(:'c2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":3}]', '{"name":"Dos Compradora","dni":"30200200","email":"dos@mail.com"}') as g2 \gset
select confirm_mp_payment(:'g2', 'MP-N1-2', 'approved', (select total from orders where id = :'g2'), 'ARS');
select pass_id as l2 from tickets where order_id = :'g2' limit 1 \gset
set role authenticated;
select pg_temp.as_user(:'c1');
select pg_temp.check(pg_temp.err(format('select split_pass(%L, 1, %L, %L, %L)', :'l2', 'x@mail.com', 'Otra Persona', '30300300')) like 'Este grupo no es tuyo%', 'solo el dueño reparte');
select pg_temp.as_user(:'c2');
select pg_temp.check(pg_temp.err(format('select split_pass(%L, 3, %L, %L, %L)', :'l2', 'x@mail.com', 'Otra Persona', '30300300')) like 'Quedan 2 lugares%', 'el titular no se reparte');
select split_pass(:'l2', 1, 'uno@mail.com', 'Uno Comprador', '30100100') as np \gset
reset role;
select pg_temp.check((select count(*) = 2 from tickets where pass_id = :'l2'), 'el grupo original queda con 2');
select pg_temp.check((select owner_id = :'c1' and holder_dni = '30100100' and pass_id = id from tickets where id = :'np'), 'la otra persona tiene su propio QR');
update events set starts_at = now() + interval '10 hours' where id = :'ev';
set role authenticated;
select pg_temp.as_user(:'c2');
select pg_temp.check(pg_temp.err(format('select split_pass(%L, 1, %L, %L, %L)', :'l2', 'x@mail.com', 'Otra Persona', '30300300')) like 'Ya pasó el límite para repartir%', 'repartir tiene el mismo límite que transferir');
reset role;
update events set starts_at = now() + interval '30 days' where id = :'ev';

\echo '62b. Si la tanda no alcanza, se completa con la siguiente'
update batches set quota = sold + reserved + 1 where id = 'b1000000-0000-0000-0000-000000000002';
select create_order_for(:'c1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":3}]', '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as mix \gset
select pg_temp.check((select count(*) = 2 and sum(quantity) = 3 from order_items where order_id = :'mix'), '1 de la tanda con consumición + 2 de la siguiente');
select confirm_mp_payment(:'mix', 'MP-N1-3', 'approved', (select total from orders where id = :'mix'), 'ARS');
select pg_temp.check((select count(distinct pass_id) = 1 and count(distinct wallet_id) = 1 from tickets where order_id = :'mix'), 'un solo QR aunque mezcle tandas');
select pg_temp.check((select w.initial = 10000 from wallets w where w.id = (select wallet_id from tickets where order_id = :'mix' limit 1)), 'saldo: solo la que tenía consumición');

\echo '63. Abrir, cerrar y programar la venta'
set role authenticated;
select pg_temp.as_user(:'c1');
select pg_temp.check(pg_temp.err(format('select set_sale_status(%L, %L)', :'ev', 'pausada')) like 'Solo un dueño%', 'solo un dueño');
select pg_temp.as_user(:'owner');
select set_sale_status(:'ev', 'pausada');
reset role;
select pg_temp.check(pg_temp.err(format('select create_order_for(%L, %L, %L, %L)', :'c1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}')) like 'La venta no está abierta%', 'cerrada: no se vende');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select set_sale_status(%L, %L, %L)', :'ev', 'programada', now() - interval '1 hour')) like 'Elegí un día%', 'no se programa en el pasado');
select set_sale_status(:'ev', 'programada', now() + interval '1 hour');
reset role;
update events set settings = jsonb_set(settings, '{sale_opens_at}', to_jsonb(now() - interval '1 minute')) where id = :'ev';
select expire_reservations();
select pg_temp.check((select status::text = 'en_venta' and not settings ? 'sale_opens_at' from events where id = :'ev'), 'abre sola a la hora programada');

\echo '64. Contador de cornudos e infieles privado y sin efectivo'
set role anon;
select pg_temp.check(not has_function_privilege('anon','public.vibe_counts(uuid)','execute'),'el contador ya no es público');
reset role;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check((vibe_counts(:'ev'))->>'cornudo' = '1' and (vibe_counts(:'ev'))->>'infiel' = '1', 'cuenta compras pagadas');
reset role;
select pg_temp.check(not has_function_privilege('authenticated', 'public.cash_sale(uuid, uuid, int, jsonb)', 'execute'), 'no se venden entradas en efectivo');
\echo 'OK: negocio N1'
