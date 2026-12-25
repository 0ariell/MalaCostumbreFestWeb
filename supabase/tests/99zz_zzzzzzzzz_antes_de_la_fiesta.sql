\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set puerta '00000000-0000-0000-0000-000000000005'
\set tipo '70000000-0000-0000-0000-000000000002'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
\echo 'Antes de la fiesta: deshacer un ingreso, número de compra y mail de devolución (25/12)'
begin;
update events set status = 'en_venta', starts_at = now() + interval '20 days', ends_at = null where id = :'ev';
update event_roles set active = true where event_id = :'ev' and user_id in (:'owner', :'puerta');
update batches set quota = quota + 20 where ticket_type_id = :'tipo';
create temp table c (n int, id uuid, code text);
do $$ declare v uuid; begin
  for n in 1..3 loop
    v := create_order_for('00000000-0000-0000-0000-0000000000b1', 'e0000000-0000-0000-0000-000000000001',
      '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Dos Compras","dni":"40555111","email":"dos@mail.com"}');
    perform confirm_mp_payment(v, 'MP-AF' || n, 'approved', (select total from orders where id = v), 'ARS');
    insert into c values (n, v);
  end loop;
end $$;
update c set code = (select short_code from orders o where o.id = c.id);
update orders o set created_at = now() - (10 - c.n) * interval '1 hour' from c where c.id = o.id;
select code as uno, id as id1 from c where n = 1 \gset
select code as dos, id as id2 from c where n = 2 \gset
select id as id3 from c where n = 3 \gset

-- 1. El pedido apunta a la compra que dijo la persona.
create function pg_temp.pide(p_ref text) returns uuid language plpgsql as $$
declare v uuid; v_code text;
begin
  delete from regret_requests where email = 'dos@mail.com';
  v_code := regret_request('e0000000-0000-0000-0000-000000000001', 'Dos Compras', '40.555.111', 'dos@mail.com', p_ref)->>'code';
  select order_id into v from regret_requests where code = v_code; return v;
end $$;
select pg_temp.check(pg_temp.pide(:'uno') = :'id1', 'con el número, esa compra y no la última');
select pg_temp.check(pg_temp.pide(' compra ' || lower(:'uno') || '.') = :'id1', 'el número escrito a su manera');
select pg_temp.check(pg_temp.pide(replace(:'uno', 'MC-', '')) = :'id1', 'solo los números');
select pg_temp.check(pg_temp.pide('compra ' || replace(:'uno', 'MC-', '') || ' de Ana') = :'id1', 'los números en una frase');
select pg_temp.check(pg_temp.pide(null) = :'id3', 'sin número, la última pagada');
select pg_temp.check(pg_temp.pide('no me acuerdo') is null, 'número desconocido con varias compras: a mano');

-- 2. Deshacer un ingreso: solo un dueño, y el ingreso original queda anotado.
select id as t from tickets where order_id = :'id1' limit 1 \gset
set local role authenticated;
select set_config('request.jwt.claim.sub', :'puerta', true);
select pg_temp.check((check_in(:'t', 'Puerta 1', 'cel', false, now())->>'ok')::boolean, 'entra');
select pg_temp.check(pg_temp.err(format('select undo_checkin(%L)', :'t')) like 'Solo un dueño%', 'la puerta no deshace');
select set_config('request.jwt.claim.sub', :'owner', true);
reset role;
update orders set contract_total = total + 1000, balance_due_at = now() - interval '1 hour' where id = :'id1';
set local role authenticated;
select pg_temp.check(pg_temp.err(format('select undo_checkin(%L)', :'t')) like 'Esa compra debe el saldo%', 'con la seña vencida, no');
reset role;
update orders set contract_total = null, balance_due_at = null where id = :'id1';
set local role authenticated;
select undo_checkin(:'t');
select pg_temp.check(pg_temp.err(format('select undo_checkin(%L)', :'t')) like 'Esa entrada no figura%', 'dos veces no');
select set_config('request.jwt.claim.sub', :'puerta', true);
select pg_temp.check((check_in(:'t', 'Puerta 1', 'cel', false, now())->>'ok')::boolean, 'vuelve a entrar');
reset role;
select pg_temp.check((select array_agg(direction order by direction) = array['in', 'in', 'out'] from checkins where ticket_id = :'t'), 'no se borra ningún ingreso');
select pg_temp.check((select count(*) = 1 from audit_log where action = 'ingreso.deshecho' and entity_id = :'t' and actor_id = :'owner'), 'queda en el historial');
select pg_temp.check(not has_function_privilege('anon', 'public.undo_checkin(uuid)', 'execute'), 'sin cuenta no se llama');
update events set status = 'finalizado' where id = :'ev';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select undo_checkin(%L)', :'t')) like 'La fiesta ya terminó%', 'terminada no se toca');
reset role;
update events set status = 'en_venta' where id = :'ev';

-- 3. El mail de devolución dice lo que se devolvió: seña y saldo si se devolvió a mano, solo el pago si fue por Mercado Pago.
create function pg_temp.mail_total(p uuid) returns int language plpgsql as $$
declare v_l uuid := gen_random_uuid(); v_id uuid;
begin
  update mail_outbox set status = 'enviando', lease = v_l, next_try_at = now() + interval '5 minutes' where order_id = p and kind = 'devolucion' returning id into v_id;
  return (mail_prepare(v_id, v_l)->'order'->>'total')::int;
end $$;
update orders set contract_total = total + 30000, balance_paid = 30000 where id = :'id2';
select set_config('mc.refund', jsonb_build_object('order', :'id2', 'origin', 'anulacion', 'method', 'manual')::text, true);
update orders set status = 'reembolsada' where id = :'id2';
select pg_temp.check(pg_temp.mail_total(:'id2') = (select total + 30000 from orders where id = :'id2'), 'seña y saldo');
select set_config('mc.refund', '', true);
update orders set status = 'reembolsada' where id = :'id3';
select pg_temp.check(pg_temp.mail_total(:'id3') = (select total from orders where id = :'id3'), 'una compra común, su total');
select pg_temp.check(pg_temp.pide(:'dos') is null, 'el número de una ya devuelta no se cambia por otra');
select pg_temp.check(pg_temp.pide('no me acuerdo') = :'id1', 'con una sola pagada no hay duda');
rollback;
\echo 'OK: antes de la fiesta'
