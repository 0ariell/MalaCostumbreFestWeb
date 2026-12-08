\ir _viejas_abrir.sql
-- Pruebas de qr_verificable.sql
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
create or replace function pg_temp.tok(p_id uuid, p_win text, p_key text) returns text language sql security definer as $$
  select 'MC1.' || p_id || '.' || p_win || '.' || left(encode(extensions.hmac(p_id::text || '.' || p_win, p_key, 'sha256'), 'hex'), 12);
$$;
grant all on all tables in schema pg_temp to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

\echo '39. Misma firma que el navegador (src/lib/domain/qr.ts)'
-- Valor de referencia calculado con node: HMAC-SHA256(sha256hex("abc"), "<id>.S")[:12]
select pg_temp.check(private.qr_key('abc') = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'clave = sha256 hex');
select pg_temp.check(left(encode(extensions.hmac('99999999-0000-0000-0000-000000000001.S', private.qr_key('abc'), 'sha256'), 'hex'), 12) = '0e5840f94c5b', 'firma igual a la del navegador');

\echo '40. Puerta en línea: firma, ventana, una sola vez'
select t.id as tk, private.qr_key(s.secret) as k from tickets t join ticket_secrets s on s.ticket_id = t.id
 where t.event_id = :'ev' and t.status = 'valida' and not exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni) order by t.id limit 1 \gset
select floor(extract(epoch from now()) / 30)::bigint as w \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err(format('select check_in_token(%L, %L, %L)', pg_temp.tok(:'tk', :'w'::text, :'k'), 'A', 'x')) like '%Sin permiso%', 'solo puerta o dueño');
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.check(check_in_token('cualquier cosa', 'A', 'x')->>'reason' = 'formato', 'formato inválido');
select pg_temp.check(check_in_token(pg_temp.tok(:'tk', :'w'::text, 'clave-falsa'), 'A', 'x')->>'reason' = 'firma_invalida', 'firma falsa');
select pg_temp.check(check_in_token(pg_temp.tok(:'tk', (:'w'::bigint - 5)::text, :'k'), 'A', 'x')->>'reason' = 'vencido', 'captura vieja: vencido');
select check_in_token(pg_temp.tok(:'tk', :'w'::text, :'k'), 'A', 'x') as r \gset
select pg_temp.check((:'r'::jsonb->>'ok')::boolean and not (:'r'::jsonb->>'fijo')::boolean, 'QR rotativo válido: pasa');
select pg_temp.check(check_in_token(pg_temp.tok(:'tk', :'w'::text, :'k'), 'B', 'y')->>'reason' = 'usada', 'segunda vez: ya ingresó');
reset role;
select t.id as tk2, private.qr_key(s.secret) as k2 from tickets t join ticket_secrets s on s.ticket_id = t.id
 where t.event_id = :'ev' and t.status = 'valida' and not exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni) order by t.id limit 1 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select check_in_token(pg_temp.tok(:'tk2', 'S', :'k2'), 'A', 'x') as r2 \gset
select pg_temp.check((:'r2'::jsonb->>'ok')::boolean and (:'r2'::jsonb->>'fijo')::boolean and (:'r2'::jsonb->>'dni') is not null, 'QR del mail: pasa pidiendo DNI');
reset role;

\echo '41. La persona recibe la clave de verificación, no el secreto'
update events set capacity = 400 where id = :'ev';
update batches set quota = quota + 5 where ticket_type_id = '70000000-0000-0000-0000-000000000002';
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Clave Prueba","dni":"40333444","email":"clave@mail.com"}') as qo \gset
select confirm_mp_payment(:'qo', 'MP-QR1', 'approved', (select total from orders where id = :'qo'), 'ARS');
select owner_id as own from tickets where order_id = :'qo' limit 1 \gset
set role authenticated;
select pg_temp.as_user(:'own');
select pg_temp.check((select bool_and(s.secret ~ '^[0-9a-f]{64}$') from my_ticket_secrets() s), 'recibe K (64 hex)');
reset role;
select pg_temp.check(not exists (select 1 from ticket_secrets s join tickets t on t.id = s.ticket_id where t.owner_id = :'own' and s.secret ~ '^[0-9a-f]{64}$'), 'el secreto crudo es otro valor');
\echo 'OK: QR verificable'
\ir _viejas_cerrar.sql
