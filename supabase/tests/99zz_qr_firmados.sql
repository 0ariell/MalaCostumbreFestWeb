\ir _viejas_abrir.sql
-- F7.2: QR firmados (MC2). Firma guardada, generación, modos por fecha, lista de la puerta y permisos.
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
grant execute on all functions in schema pg_temp to authenticated, service_role;

\echo 'QR1. Sin firma todavía: todo como antes (MC1)'
select t.id as tk, t.owner_id as own, private.qr_gen(s.secret) as g from tickets t join ticket_secrets s on s.ticket_id = t.id
 where t.event_id = :'ev' and t.status = 'valida' and t.owner_id is not null and coalesce(t.pass_id, t.id) = t.id order by t.id limit 1 \gset
select pg_temp.check(private.qr_mode(:'ev') = 'ambos', 'por omisión: firmados + viejos');
select pg_temp.check(private.qr_display(:'tk') like 'MC1.%', 'sin firma, el mail lleva MC1');
select pg_temp.check(:'g' ~ '^[0-9a-f]{8}$', 'generación: 8 hex');

\echo 'QR2. La firma solo la guarda el servicio, y solo si la generación sigue vigente'
\set sig 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check(pg_temp.err(format('select qr_worker_save(%L)', jsonb_build_array(jsonb_build_object('ticket_id', :'tk', 'gen', :'g', 'sig', :'sig')))) like '%permission denied%', 'un usuario no puede guardar firmas');
select pg_temp.check(pg_temp.err('select qr_worker_key()') like '%permission denied%', 'un usuario no ve la clave privada');
select pg_temp.check(pg_temp.err('select qr_worker_pending(5)') like '%permission denied%', 'un usuario no ve pendientes');
reset role;
set role service_role;
select pg_temp.check(exists (select 1 from qr_worker_pending(2000) p where p.ticket_id = :'tk' and p.gen = :'g'), 'la entrada está pendiente de firmar');
select pg_temp.check(qr_worker_save(jsonb_build_array(jsonb_build_object('ticket_id', :'tk', 'gen', 'deadbeef', 'sig', :'sig'))) = 0, 'generación vieja: no se guarda');
select pg_temp.check(qr_worker_save(jsonb_build_array(jsonb_build_object('ticket_id', :'tk', 'gen', :'g', 'sig', :'sig'))) = 1, 'generación vigente: se guarda');
select pg_temp.check(not exists (select 1 from qr_worker_pending(2000) p where p.ticket_id = :'tk'), 'ya no está pendiente');
select pg_temp.check(qr_worker_init_key(repeat('A', 43), 'privada-1')->>'public_key' = repeat('A', 43), 'primera clave');
select pg_temp.check(qr_worker_init_key(repeat('B', 43), 'privada-2')->>'private_key' = 'privada-1', 'si ya hay clave, gana la primera');
reset role;
select worker_token as wt from private.qr_state \gset
set role service_role;
select pg_temp.check(not qr_worker_authorize('x') and qr_worker_authorize(:'wt'), 'token del trabajador');
reset role;

\echo 'QR3. Con firma: el mail y Mis entradas muestran MC2; la puerta lo acepta en línea'
select 'MC2.' || :'tk' || '.' || :'g' || '.' || :'sig' as mc2 \gset
select pg_temp.check(private.qr_display(:'tk') = :'mc2' and private.mail_pass(:'tk')->>'token' = :'mc2', 'el mail lleva el QR firmado');
select pg_temp.check(private.qr_static(:'tk') like 'MC1.%', 'qr_static sigue siendo el MC1 (control de mails repetidos)');
select pg_temp.check((private.qr_verify(:'mc2')->>'ok')::boolean and (private.qr_verify(:'mc2')->>'fijo')::boolean, 'MC2 válido');
select pg_temp.check(private.qr_verify(replace(:'mc2', '.AAAA', '.BAAA'))->>'reason' = 'firma_invalida', 'firma cambiada: no');
select pg_temp.check(private.qr_verify('MC2.' || :'tk' || '.00000000.' || :'sig')->>'reason' = 'firma_invalida', 'otra generación: no');
select pg_temp.check(private.qr_verify(private.qr_display(:'tk'))->>'ok' = 'true', 'lo que muestra el mail pasa');
select pg_temp.check(private.verify_qr(:'mc2')->>'ticket_id' = :'tk' and (private.verify_qr(:'mc2')->>'fijo')::boolean, 'la barra lee el QR firmado');
set role authenticated;
select pg_temp.as_user(:'own');
select pg_temp.check((select secret from my_ticket_secrets() where ticket_id = :'tk') = :'mc2', 'Mis entradas recibe el QR firmado');
reset role;

\echo 'QR4. Transferir o repartir cambia la generación: el MC2 viejo deja de servir'
update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex') where ticket_id = :'tk';
select pg_temp.check(private.qr_verify(:'mc2')->>'reason' = 'firma_invalida', 'MC2 de antes de transferir: no');
select pg_temp.check(private.qr_display(:'tk') like 'MC1.%', 'mientras se vuelve a firmar, MC1');
select pg_temp.check(exists (select 1 from public.qr_worker_pending(2000) p where p.ticket_id = :'tk'), 'vuelve a quedar pendiente');
select private.qr_gen(secret) as g2 from ticket_secrets where ticket_id = :'tk' \gset
set role service_role;
select qr_worker_save(jsonb_build_array(jsonb_build_object('ticket_id', :'tk', 'gen', :'g2', 'sig', :'sig')));
reset role;
select 'MC2.' || :'tk' || '.' || :'g2' || '.' || :'sig' as mc2 \gset
select left(encode(extensions.digest(:'sig', 'sha256'), 'hex'), 16) as sc \gset

\echo 'QR5. Interruptor por fecha: solo el dueño, auditado'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f7', 'puerta-qr@mail.com') on conflict do nothing;
insert into event_roles (user_id, event_id, role, active) values ('00000000-0000-0000-0000-0000000000f7', :'ev', 'puerta', true) on conflict do nothing;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f7');
select pg_temp.check(pg_temp.err(format('select owner_set_qr_mode(%L, %L)', :'ev', 'solo')) like '%Sin permiso%', 'la puerta no cambia el modo');
select pg_temp.check((door_qr_config(:'ev')->>'public_key') = repeat('A', 43), 'la puerta recibe la clave pública');
select pg_temp.check((select bool_and(verify_key is not null and qr_gen ~ '^[0-9a-f]{8}$') from door_list_v3(:'ev')), 'ambos: la lista trae clave y generación');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check(pg_temp.err(format('select owner_set_qr_mode(%L, %L)', :'ev', 'cualquiera')) like '%válida%', 'modo inválido');
select owner_set_qr_mode(:'ev', 'solo');
select pg_temp.check(door_qr_config(:'ev')->>'mode' = 'solo', 'modo solo');
select pg_temp.check((select bool_and(verify_key is null) from door_list_v3(:'ev')), 'solo: la lista ya no trae la clave de cada entrada');
select pg_temp.check((select bool_and(verify_key is null) from door_list_v2(:'ev')), 'solo: la lista vieja tampoco');
select pg_temp.check((select qr_check from door_list_v3(:'ev') where ticket_id = :'tk') = :'sc', 'huella de la firma para celulares sin Ed25519');
select pg_temp.check(not exists (
  select ticket_id, pass_id, holder_name, holder_dni, type_name, status, blocked, used_at, vip, deadline, balance_due from door_list_v2(:'ev')
  except select ticket_id, pass_id, holder_name, holder_dni, type_name, status, blocked, used_at, vip, deadline, balance_due from door_list_v3(:'ev')),
  'v3 trae lo mismo que v2 (grupo, horario, saldo)');
select pg_temp.as_user('00000000-0000-0000-0000-000000000099');
select pg_temp.check(pg_temp.err(format('select door_qr_config(%L)', :'ev')) like '%Sin permiso%', 'un extraño no pide la configuración');
select pg_temp.check(not exists (select 1 from door_list_v3(:'ev')), 'un extraño no ve la lista');
reset role;
select pg_temp.check(exists (select 1 from audit_log where action = 'qr.modo' and event_id = :'ev' and detail->>'ahora' = 'solo'), 'auditado');
select pg_temp.check((private.qr_verify(:'mc2')->>'ok')::boolean, 'solo: MC2 pasa');
select t.id as tk3 from tickets t where t.event_id = :'ev' and t.status = 'valida' and t.id <> :'tk' order by t.id limit 1 \gset
select pg_temp.check(private.qr_verify(private.qr_static(:'tk3'))->>'reason' = 'qr_viejo', 'solo: MC1 no pasa (qr_viejo)');
select pg_temp.check(private.verify_qr(private.qr_static(:'tk3'))->>'reason' = 'qr_viejo', 'solo: tampoco en la barra');
set role service_role;
select pg_temp.check(exists (select 1 from qr_worker_pending(5, true)), 'hay entradas sin firmar en una fecha "solo nuevos"');
reset role;

\echo 'QR6. Como antes ("no"): MC1 en todos lados'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select owner_set_qr_mode(:'ev', 'no');
reset role;
select pg_temp.check(private.qr_display(:'tk') like 'MC1.%', 'no: el mail vuelve a MC1');
select pg_temp.check((private.qr_verify(private.qr_static(:'tk3'))->>'ok')::boolean, 'no: MC1 pasa');
set role authenticated;
select pg_temp.as_user(:'own');
select pg_temp.check((select bool_and(secret ~ '^[0-9a-f]{64}$') from my_ticket_secrets()), 'no: Mis entradas recibe la clave de siempre');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select owner_set_qr_mode(:'ev', 'ambos');
reset role;

\echo 'QR6b. La fecha de prueba abierta firma sus QR aunque ya haya pasado; la de una fecha vieja, no'
update events set starts_at = now() - interval '30 days', ends_at = now() - interval '29 days' where id = :'ev';
set role service_role;
select pg_temp.check(not exists (select 1 from qr_worker_pending(2000) p join tickets t on t.id = p.ticket_id where t.event_id = :'ev'), 'fecha vieja: no se firma');
reset role;
update events set is_sandbox = true, sandbox_closed_at = null where id = :'ev';
set role service_role;
select pg_temp.check(exists (select 1 from qr_worker_pending(2000) p join tickets t on t.id = p.ticket_id where t.event_id = :'ev'), 'prueba abierta: se firma');
reset role;
update events set is_sandbox = false where id = :'ev';

\echo 'QR7. Las tablas de firma no se leen desde la web'
set role authenticated;
select pg_temp.check(pg_temp.err('select * from private.qr_signing') like '%permission denied%', 'clave privada protegida');
reset role;
set role anon;
select pg_temp.check(pg_temp.err(format('select door_list_v3(%L)', :'ev')) like '%permission denied%', 'anónimo sin lista');
reset role;
select pg_temp.check((private.tick()->'fallas') = '[]'::jsonb, 'la tarea de cada minuto sigue sin fallas');
\echo 'OK: QR firmados'
\ir _viejas_cerrar.sql
