\set ON_ERROR_STOP on
-- Resumen semanal (20261208192314): cuenta la semana de cada fecha real y encola un aviso a sus dueños.
-- Usa una fecha propia y vacía, para que las ventas de otras pruebas no cambien los números.
\set ev 'e0000000-0000-0000-0000-0000000000d1'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
begin;
insert into events (id, name, starts_at, venue, capacity, status) values (:'ev', 'Fecha resumen', now() + interval '5 days', 'Lugar', 100, 'en_venta');
insert into orders (event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, pay_method, paid_at)
  values (:'ev', '00000000-0000-0000-0000-000000000007', 'cliente', '40000007', 'cliente@t', 'online', 'pagada', 12345, 12345,
          '00000000-0000-0000-0000-000000000007', 'mp', now() - interval '1 day');
select body as cuerpo from private.weekly_summary() where event_id = :'ev' \gset
select pg_temp.check(:'cuerpo' like '1 ventas · $12.345 ·%', 'cuenta 1 venta y suma $12.345 de esa fecha');
select pg_temp.check(:'cuerpo' like '%alarmas: 0 · mails con error: 0 · pagos para revisar: 0 · todo en orden', 'sin problemas dice todo en orden');
update events set is_sandbox = true where id = :'ev';
select pg_temp.check(not exists(select 1 from private.weekly_summary() where event_id = :'ev'), 'una fecha de prueba no se resume');
update events set is_sandbox = false where id = :'ev';
select count(*) as antes from push_outbox \gset
select private.send_weekly_summary() as n \gset
select pg_temp.check(:n >= 1 and (select count(*) from push_outbox) = :antes + :n, 'encola un aviso por fecha');
select pg_temp.check(exists(select 1 from push_outbox where event_id = :'ev' and title like '%Tu semana%'), 'el aviso es de esa fecha');
select pg_temp.check(not has_function_privilege('authenticated', 'private.send_weekly_summary()', 'execute')
  and not has_function_privilege('anon', 'private.send_weekly_summary()', 'execute'), 'nadie de afuera lo dispara');
rollback;
\echo 'OK: resumen semanal'
