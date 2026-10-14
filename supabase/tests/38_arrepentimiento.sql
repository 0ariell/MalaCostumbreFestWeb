-- Pruebas de arrepentimiento.sql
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
grant all on all tables in schema pg_temp to authenticated, anon;

\echo '55. Botón de arrepentimiento sin cuenta'
update events set starts_at = now() + interval '30 days' where id = :'ev';
update batches set quota = quota + 5 where ticket_type_id = '70000000-0000-0000-0000-000000000002';
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Arre Pentida","dni":"40777666","email":"arre@mail.com"}') as o \gset
select confirm_mp_payment(:'o', 'MP-AR1', 'approved', (select total from orders where id = :'o'), 'ARS');

set role anon;
select pg_temp.check(pg_temp.err(format('select regret_request(%L, %L, %L, %L)', :'ev', 'Arre Pentida', '12', 'arre@mail.com')) like 'Revisá el DNI%', 'valida el DNI');
select (regret_request(:'ev', 'Arre Pentida', '40.777.666', 'ARRE@mail.com ', null))->>'code' as code \gset
select pg_temp.check(:'code' ~ '^ARR-[0-9A-F]{8}$', 'devuelve código de trámite');
select pg_temp.check((select count(*) from regret_requests) = 0, 'un visitante no lee los pedidos');
-- Un pedido de alguien que no compró responde igual (no filtra si compró o no).
select pg_temp.check((regret_request(:'ev', 'Nadie Compro', '30111222', 'nadie@mail.com'))->>'code' like 'ARR-%', 'misma respuesta sin compra');
select regret_request(:'ev', 'Arre Pentida', '40777666', 'arre@mail.com');
select regret_request(:'ev', 'Arre Pentida', '40777666', 'arre@mail.com');
select pg_temp.check(pg_temp.err(format('select regret_request(%L, %L, %L, %L)', :'ev', 'Arre Pentida', '40777666', 'arre@mail.com')) like 'Ya recibimos%', 'límite por día');
reset role;

select pg_temp.check((select order_id = :'o' and in_term and status = 'pendiente' from regret_requests where code = :'code'), 'vincula la compra y está en plazo');
select pg_temp.check((select order_id is null from regret_requests where email = 'nadie@mail.com'), 'sin compra no vincula');

-- Solo un dueño lo ve y lo resuelve.
select user_id as owner from event_roles where event_id = :'ev' and role = 'owner' and active limit 1 \gset
select id as rid from regret_requests where code = :'code' \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check((select count(*) from regret_requests) = 0, 'otro usuario no lo ve');
select pg_temp.check(pg_temp.err(format('select regret_resolve(%L, %L)', :'rid', 'resuelto')) like 'Solo un dueño%', 'otro usuario no lo resuelve');
select pg_temp.as_user(:'owner');
select pg_temp.check((select count(*) from regret_requests where code = :'code') = 1, 'el dueño lo ve');
select regret_resolve(:'rid', 'resuelto', 'devuelto por MP');
reset role;
select pg_temp.check((select status = 'resuelto' and resolved_at is not null and note = 'devuelto por MP' from regret_requests where code = :'code'), 'queda resuelto');

-- Fuera de plazo: a menos de 24 h de la fiesta.
update events set starts_at = now() + interval '10 hours' where id = :'ev';
select (regret_request(:'ev', 'Tarde Llego', '41000111', 'tarde@mail.com'))->>'code' as late \gset
select pg_temp.check((select not in_term from regret_requests where code = :'late'), 'marca fuera de plazo');
update events set starts_at = now() + interval '30 days' where id = :'ev';
\echo 'OK: arrepentimiento'
