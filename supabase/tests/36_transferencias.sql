-- Pruebas de transferencias.sql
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

\echo '54. Transferir una entrada'
update events set capacity = 400, starts_at = now() + interval '30 days' where id = :'ev';
update batches set quota = quota + 5 where ticket_type_id = '70000000-0000-0000-0000-000000000002';
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Trans Ferente","dni":"40888999","email":"comprador@mail.com"}') as o \gset
select confirm_mp_payment(:'o', 'MP-TR1', 'approved', (select total from orders where id = :'o'), 'ARS');
select id as tk, (select secret from ticket_secrets where ticket_id = tickets.id) as old from tickets where order_id = :'o' \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err(format('select transfer_ticket(%L, %L, %L, %L)', :'tk', 'x@mail.com', 'Alguien Más', '40111999')) like 'Esta entrada no es tuya%', 'solo el dueño de la entrada');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check(pg_temp.err(format('select transfer_ticket(%L, %L, %L, %L)', :'tk', 'nueva@mail.com', 'Nueva Dueña', '12')) like 'Revisá el DNI%', 'DNI inválido');
select transfer_ticket(:'tk', 'Nueva@Mail.com', 'Nueva Dueña', '41.222.000');
reset role;
select pg_temp.check((select owner_id is null and holder_dni = '41222000' and holder_email = 'nueva@mail.com' and transfers = 1 from tickets where id = :'tk'), 'pasa a la otra persona');
select pg_temp.check((select secret from ticket_secrets where ticket_id = :'tk') <> :'old', 'el QR anterior deja de valer');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'nueva@mail.com');
insert into profiles (id, name, email) values ('00000000-0000-0000-0000-0000000000d1', 'Nueva Dueña', 'nueva@mail.com') on conflict (id) do nothing;
select pg_temp.check((select owner_id from tickets where id = :'tk') = '00000000-0000-0000-0000-0000000000d1', 'al registrarse la ve en su cuenta');
update events set starts_at = now() + interval '2 hours' where id = :'ev';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check(pg_temp.err(format('select transfer_ticket(%L, %L, %L, %L)', :'tk', 'otra@mail.com', 'Otra Persona', '41333000')) like 'Ya pasó el límite%', 'no se transfiere sobre la hora');
reset role;
\echo 'OK: transferencias'
