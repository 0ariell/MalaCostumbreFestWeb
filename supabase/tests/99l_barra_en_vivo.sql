-- Barra en vivo: quién puede entrar al canal de una caja.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
\set door '00000000-0000-0000-0000-000000000005'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into event_roles (user_id, event_id, role, active) values (:'bar', :'ev', 'barra', true) on conflict (user_id, event_id, role) do update set active = true;
update event_roles set active = false where user_id = :'door' and event_id = :'ev' and role = 'barra';
update bar_shifts set closed_at = now(), counted_cash = 0, expected_cash = 0, difference = 0, cash_sales = 0, withdrawals = 0 where closed_at is null and user_id = :'bar';
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra V', 0, gen_random_uuid()) returning id as sh \gset

\echo '99l. Barra en vivo'
set role authenticated;
select pg_temp.as_user(:'bar');
select pg_temp.check(private.bar_live_ok('bar:' || :'sh'), 'la barra entra al canal de una caja abierta');
select pg_temp.check(not private.bar_live_ok('bar:' || gen_random_uuid()), 'una caja que no existe: no');
select pg_temp.check(not private.bar_live_ok('otra:' || :'sh'), 'otro canal: no');
select pg_temp.check(not private.bar_live_ok('bar:x'' or 1=1'), 'un nombre raro no rompe nada');
select pg_temp.as_user(:'owner');
select pg_temp.check(private.bar_live_ok('bar:' || :'sh'), 'un dueño también');
select pg_temp.as_user(:'door');
select pg_temp.check(not private.bar_live_ok('bar:' || :'sh'), 'la puerta no');
reset role;
update bar_shifts set closed_at = now(), counted_cash = 0, expected_cash = 0, difference = 0, cash_sales = 0, withdrawals = 0 where id = :'sh';
set role authenticated;
select pg_temp.as_user(:'bar');
select pg_temp.check(not private.bar_live_ok('bar:' || :'sh'), 'con la caja cerrada, el canal se cierra');
reset role;
rollback;
\echo 'OK: barra en vivo'
