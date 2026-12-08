\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
\set c2 '00000000-0000-0000-0000-0000000000e2'
\set owner '00000000-0000-0000-0000-000000000001'
\ir _viejas_abrir.sql
create or replace function pg_temp.check(cond boolean,msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALLÓ: %',msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub',p::text,false) $$;
-- Toma y arma el mail pendiente de un tipo (como lo hace la función enviar-mails).
create or replace function pg_temp.prepare_kind(p_kind text) returns jsonb language plpgsql as $$
declare j jsonb; m jsonb;
begin
  update mail_outbox set next_try_at = now() + interval '1 day' where status = 'pendiente' and kind <> p_kind;
  j := public.mail_claim(1)->0;
  update mail_outbox set next_try_at = now() where status = 'pendiente' and kind <> p_kind;
  if j is null then return null; end if;
  m := public.mail_prepare((j->>'id')::uuid, (j->>'lease')::uuid);
  perform public.mail_done((j->>'id')::uuid, (j->>'lease')::uuid, true, null, 'prov');
  return m;
end $$;

\echo 'Mails completos: transferencia, vencida, devolución, arrepentimiento, equipo y casilla de respuestas'
update mail_outbox set status='omitido';
update events set starts_at=now()+interval '30 days',capacity=2000,status='en_venta',
  settings=settings||'{"transfer_alias":"mala.costumbre.mp","transfer_holder":"TTF SRL","transfer_reservation_minutes":120}' where id=:'ev';
update batches set quota=quota+20 where ticket_type_id='71000000-0000-0000-0000-000000000001' and not free;

-- Transferencia pendiente: un mail con alias, monto y código.
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":2}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as tr \gset
select pg_temp.check(not exists(select 1 from mail_outbox where order_id=:'tr'),'reserva por MP no manda nada');
select set_order_transfer(:'tr');
select pg_temp.check((select count(*)=1 from mail_outbox where order_id=:'tr' and kind='transferencia'),'elegir transferencia deja un mail');
select pg_temp.prepare_kind('transferencia') as m \gset
select pg_temp.check((:'m'::jsonb->'order'->>'alias')='mala.costumbre.mp' and (:'m'::jsonb->'order'->>'code') ~ '^MC-' and (:'m'::jsonb->'order'->>'total')::int>0,'el mail trae alias, código y monto');

-- Vence sin pagar: avisa que el lugar se liberó.
update orders set reserved_until=now()-interval '1 minute' where id=:'tr';
select expire_reservations();
select pg_temp.check((select count(*)=1 from mail_outbox where order_id=:'tr' and kind='vencida'),'reserva vencida avisa');
select pg_temp.prepare_kind('vencida') as m \gset
select pg_temp.check((:'m'::jsonb->'order'->>'code') ~ '^MC-','el aviso de vencida trae el código');

-- Una reserva por Mercado Pago que vence no manda mail (nunca eligió transferencia).
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as mp \gset
update orders set reserved_until=now()-interval '1 minute' where id=:'mp';
select expire_reservations();
select pg_temp.check(not exists(select 1 from mail_outbox where order_id=:'mp'),'MP vencido no manda nada');

-- Devolución.
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as dv \gset
select confirm_payment(:'dv','MAIL-DV',true);
update orders set status='reembolsada' where id=:'dv';
select pg_temp.check((select count(*)=1 from mail_outbox where order_id=:'dv' and kind='devolucion'),'devolución avisa');
select pg_temp.prepare_kind('devolucion') as m \gset
select pg_temp.check((:'m'::jsonb->'order'->>'total')::int>0,'el aviso de devolución trae el monto');

-- Arrepentimiento: recibido y resuelto, sin cuenta.
select regret_request(:'ev','Persona Arrepentida','30999888','arrepentida@mail.com',null) as rg \gset
select pg_temp.check((select count(*)=1 and bool_and(ref_id is not null) from mail_outbox where kind='arrepentimiento' and to_email='arrepentida@mail.com'),'pedido recibido avisa');
select pg_temp.prepare_kind('arrepentimiento') as m \gset
select pg_temp.check((:'m'::jsonb->'regret'->>'code') is not null and (:'m'::jsonb->>'name')='Persona Arrepentida','el aviso trae el código del pedido');
select id as rid from regret_requests where email='arrepentida@mail.com' \gset
set role authenticated;
select pg_temp.as_user(:'owner');
select regret_resolve(:'rid','resuelto','Te devolvimos el total.');
reset role;
select pg_temp.prepare_kind('arrepentimiento_resuelto') as m \gset
select pg_temp.check((:'m'::jsonb->'regret'->>'status')='resuelto' and (:'m'::jsonb->'regret'->>'note')='Te devolvimos el total.','resuelto avisa con la nota');

-- Equipo: invitación a alguien sin cuenta.
insert into event_invitations (event_id,email,name,role) values (:'ev','nueva-publica@mail.com','Nueva Pública','rrpp');
select pg_temp.prepare_kind('equipo') as m \gset
select pg_temp.check((:'m'::jsonb->'invite'->>'role')='rrpp' and (:'m'::jsonb->'invite'->>'has_account')::boolean=false,'la invitación dice el rol y que falta crear la cuenta');

-- Casilla de respuestas: solo dueños; el trabajador la recibe.
set role authenticated;
select pg_temp.as_user(:'c2');
select pg_temp.check(pg_temp.err(format('select mail_set_reply_to(%L,%L)',:'ev','x@mail.com')) like 'Solo un dueño%','solo un dueño cambia la casilla');
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select mail_set_reply_to(%L,%L)',:'ev','no-es-mail')) like 'Revisá el mail%','mail inválido');
select mail_set_reply_to(:'ev','Hola@MalaCostumbreFest.com.ar');
select pg_temp.check((mail_status(:'ev')->>'reply_to')='hola@malacostumbrefest.com.ar','el panel ve la casilla');
reset role;
select pg_temp.check((public.mail_worker_config()->>'replyTo')='hola@malacostumbrefest.com.ar','el trabajador recibe la casilla');
set role authenticated;
select pg_temp.check(pg_temp.err('select public.mail_worker_config()') like '%permission denied%','la configuración del trabajador no es pública');
reset role;
\echo 'OK: mails completos'
\ir _viejas_cerrar.sql
