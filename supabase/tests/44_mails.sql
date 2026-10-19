\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
\set owner '00000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean,msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALLÓ: %',msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub',p::text,false) $$;

\echo 'Correos: compra transaccional, grupos, titular sin cuenta, QR vigente, leases y permisos'
-- Aislar la cola de correos creada por las pruebas previas.
update mail_outbox set status='omitido';
update profiles set email='owner-mail@mail.test' where id=:'owner';
update events set starts_at=now()+interval '30 days',capacity=2000,status='en_venta' where id=:'ev';
update batches set quota=quota+20 where ticket_type_id='71000000-0000-0000-0000-000000000001' and not free;
update ticket_types set max_per_order=1000 where id='71000000-0000-0000-0000-000000000001'; -- el máximo por persona suma compras: estas pruebas compran muchas veces con el mismo DNI
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":3}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as ord \gset
select pg_temp.check(not exists(select 1 from mail_outbox where order_id=:'ord'),'reserva impaga no manda');
select confirm_payment(:'ord','MAIL-'||:'ord',true);
select pg_temp.check((select count(*)=1 from mail_outbox where order_id=:'ord'),'una compra deja un mail');
select pg_temp.check((select status='pendiente' from mail_outbox where order_id=:'ord'),'sin proveedor queda pendiente');
update orders set status='pagada' where id=:'ord';
select pg_temp.check((select count(*)=1 from mail_outbox where order_id=:'ord'),'confirmación repetida no duplica');
select id as lead from tickets where order_id=:'ord' and pass_id=id \gset
select private.qr_static(:'lead') as old_token \gset
select pg_temp.check((private.qr_verify(:'old_token')->>'ok')::boolean,'QR fijo compatible con puerta');
select public.mail_claim(1)->0 as job \gset
select pg_temp.check((public.mail_prepare((:'job'::jsonb->>'id')::uuid,(:'job'::jsonb->>'lease')::uuid)->'passes'->0->>'people')::int=3,'un QR para tres');
select pg_temp.check(public.mail_claim(1)='[]'::jsonb,'otra corrida no toma lease activo');

-- Repartir después del claim: prepare vuelve a contar los lugares justo antes de mandar.
set role authenticated;
select pg_temp.as_user(:'c1');
select split_pass(:'lead',2,'juan-sin-cuenta@mail.com','Juan Receptor','40888000') as split \gset
reset role;
select pg_temp.check((select owner_id is null from tickets where id=:'split'),'Juan recibe sin tener cuenta');
select pg_temp.check((select count(*)=1 from mail_outbox where kind='recibida' and pass_id=:'split'),'un mail por grupo repartido');
select pg_temp.check((public.mail_prepare((:'job'::jsonb->>'id')::uuid,(:'job'::jsonb->>'lease')::uuid)->'passes'->0->>'people')::int=1,'el mail de compra usa el grupo actual');
select public.mail_done((:'job'::jsonb->>'id')::uuid,(:'job'::jsonb->>'lease')::uuid,true,null,'provider-1');
select public.mail_claim(1)->0 as received \gset
select pg_temp.check((public.mail_prepare((:'received'::jsonb->>'id')::uuid,(:'received'::jsonb->>'lease')::uuid)->'passes'->0->>'token')=private.qr_static(:'split'),'firma nueva tras repartir');

-- Reenvío sin dueño ni cuenta no es público.
set role anon;
select pg_temp.check(pg_temp.err('select mail_claim(1)') like 'permission denied%','anon no toma correos');
select pg_temp.check(pg_temp.err('select mail_worker_authorize(''x'')') like 'permission denied%','anon no valida token interno');
select pg_temp.check(pg_temp.err('select count(*) from mail_outbox') like 'permission denied%','cola privada');
reset role;
set role authenticated;
select pg_temp.as_user(:'c1');
select pg_temp.check(pg_temp.err(format('select resend_ticket_mail(%L)',:'split')) like 'Esta entrada no es tuya%','comprador no reenvía QR transferido');
select resend_ticket_mail(:'lead');
select pg_temp.check(pg_temp.err(format('select resend_ticket_mail(%L)',:'lead')) like 'Ya pediste%','límite real de 10 minutos');
select pg_temp.check(pg_temp.err(format('select mail_status(%L)',:'ev')) like 'Solo un dueño%','estado solo dueños');
select transfer_ticket(:'lead','otra@mail.com','Otra Persona','40111222');
reset role;
select pg_temp.check(private.qr_verify(:'old_token')->>'reason'='firma_invalida','QR anterior invalidado');
select pg_temp.check((select count(*)=1 from mail_outbox where kind='recibida' and pass_id=:'lead' and to_email='otra@mail.com'),'transferencia agrupada no duplica por sus dos updates');

-- Titular cambió después de preparar: pendiente del mail anterior se omite.
select id as resend from mail_outbox where pass_id=:'lead' and kind='reenvio' \gset
update mail_outbox set status='omitido' where id<>:'resend' and status='pendiente';
select public.mail_claim(1)->0 as stale \gset
select pg_temp.check(public.mail_prepare((:'stale'::jsonb->>'id')::uuid,(:'stale'::jsonb->>'lease')::uuid) is null,'no manda QR al anterior titular');
select pg_temp.check((select status='omitido' from mail_outbox where id=:'resend'),'omisión queda registrada');

-- Lease vencido: se recupera; un trabajador viejo no puede pisar su resultado.
update mail_outbox set next_try_at=now()-interval '1 second' where id=(:'received'::jsonb->>'id')::uuid;
select public.mail_claim(1)->0 as reclaimed \gset
select public.mail_done((:'received'::jsonb->>'id')::uuid,(:'received'::jsonb->>'lease')::uuid,true,null,'old-worker');
select pg_temp.check((select status='enviando' from mail_outbox where id=(:'reclaimed'::jsonb->>'id')::uuid),'ACK viejo ignorado');
select public.mail_done((:'reclaimed'::jsonb->>'id')::uuid,(:'reclaimed'::jsonb->>'lease')::uuid,false,'timeout',null,4);
select pg_temp.check((select status='pendiente' and next_try_at>now()+interval '3 minutes' from mail_outbox where id=(:'reclaimed'::jsonb->>'id')::uuid),'reintento con espera');
select pg_temp.check(public.mail_worker_authorize('no')=false,'token incorrecto rechazado');
select pg_temp.check(public.mail_worker_authorize((select worker_token from private.mail_state))=false,'credencial cruda no sirve como llamada');
select pg_temp.check(public.mail_worker_authorize(private.mail_worker_token()),'firma temporal correcta aceptada');
select pg_temp.check(public.mail_worker_authorize(regexp_replace(private.mail_worker_token(),'[0-9]+','0000000000',1))=false,'firma vieja o adulterada rechazada');

-- Transferir a la misma dirección igualmente rota el QR y deja un mail nuevo.
update tickets set owner_id=:'c1' where pass_id=:'lead';
set role authenticated;
select pg_temp.as_user(:'c1');
select transfer_ticket(:'lead','otra@mail.com','Otra Persona','40111222');
reset role;
select pg_temp.check((select count(*)=2 from mail_outbox where kind='recibida' and pass_id=:'lead' and to_email='otra@mail.com'),'misma dirección y QR nuevo tienen nuevo mail');

-- Rollback de compra también revierte su mail.
begin;
savepoint purchase;
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as rollback_order \gset
select confirm_payment(:'rollback_order','MAIL-ROLLBACK-'||:'rollback_order',true);
rollback to purchase;
select pg_temp.check(not exists(select 1 from mail_outbox where order_id=:'rollback_order'),'rollback no deja mail huérfano');
commit;
set role authenticated;
select pg_temp.as_user(:'owner');
select mail_test(:'ev');
select pg_temp.check(pg_temp.err(format('select mail_test(%L)',:'ev')) like 'Esperá un minuto%','prueba limitada');
reset role;
\echo 'OK: correos de entradas'
