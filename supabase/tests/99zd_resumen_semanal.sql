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
insert into private.retired_events (event_id) values (:'ev');
select pg_temp.check(not exists(select 1 from private.weekly_summary() where event_id = :'ev'), 'una fecha borrada no se resume');
delete from private.retired_events where event_id = :'ev';
-- Una semana con problemas: un mail con error, un pago para revisar y una alarma.
insert into mail_outbox (event_id, kind, to_email, dedupe, status, last_error) values (:'ev', 'prueba', 'x@example.test', 'resumen-semanal-error', 'error', 'falló');
insert into recon_items (kind, ref_id, event_id, status) values ('orden', gen_random_uuid(), :'ev', 'error');
insert into private.health_alerts (key, event_id, last_sent, detail) values ('prueba-resumen', :'ev', now(), 'prueba');
select body as cuerpo2 from private.weekly_summary() where event_id = :'ev' \gset
select pg_temp.check(:'cuerpo2' like '%alarmas: 1 · mails con error: 1 · pagos para revisar: 1 · mirá el panel', 'cuenta alarmas, mails con error y pagos para revisar');
select count(*) as antes from push_outbox \gset
select private.send_weekly_summary() as n \gset
select pg_temp.check(:n = (select count(*) from private.weekly_summary()) and (select count(*) from push_outbox) = :antes + :n, 'encola exactamente un aviso por fecha resumida');
select pg_temp.check(exists(select 1 from push_outbox where event_id = :'ev' and title like '%Tu semana%'), 'el aviso es de esa fecha');
select pg_temp.check(not has_function_privilege('authenticated', 'private.send_weekly_summary()', 'execute')
  and not has_function_privilege('anon', 'private.send_weekly_summary()', 'execute')
  and not has_function_privilege('anon', 'private.weekly_summary(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'private.weekly_summary(timestamptz)', 'execute'), 'nadie de afuera lo dispara ni lo lee');
-- La tarea de los lunes existe donde hay pg_cron (la base de prueba local no lo tiene).
do $$ declare ok boolean; begin
  if to_regclass('cron.job') is null then
    -- No se aprueba en vacío: se dice que no se probó acá.
    raise notice 'SALTEADA: esta base no tiene pg_cron. En producción la tarea resumen-semanal (0 12 * * 1) se comprobó el 08/12.';
    return;
  end if;
  execute $q$select exists(select 1 from cron.job where jobname = 'resumen-semanal' and schedule = '0 12 * * 1')$q$ into ok;
  perform pg_temp.check(ok, 'la tarea de los lunes existe');
end $$;
rollback;
\echo 'OK: resumen semanal'
