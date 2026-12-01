\set ON_ERROR_STOP on
-- Alarmas de negocio (20261201005539): detecta, avisa una sola vez y solo los dueños consultan.
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
begin;
update events set status = 'en_venta', is_sandbox = false where id = :'ev';
insert into orders (event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, total, created_by, pay_method, paid_at)
  values (:'ev', '00000000-0000-0000-0000-000000000007', 'cliente', '40000007', 'cliente@t', 'online', 'pagada', 1000, 1000,
          '00000000-0000-0000-0000-000000000007', 'mp', now() - interval '30 minutes')
  returning id as sin_qr \gset
delete from tickets where order_id = :'sin_qr';
select pg_temp.check(exists(select 1 from private.health_problems() where key = 'pagadas_sin_qr:' || :'ev'), 'detecta una compra pagada sin QR');
select count(*) as antes from push_outbox \gset
select private.health_check() as r1 \gset
select pg_temp.check((select count(*) from push_outbox) > :antes, 'encola el aviso a los dueños');
select pg_temp.check(exists(select 1 from push_outbox where event_id = :'ev' and title like '%sin QR%' and sent_at is null), 'el aviso es de esa fecha');
select count(*) as despues from push_outbox \gset
select private.health_check() as r2 \gset
select pg_temp.check((select count(*) from push_outbox) = :despues, 'no repite el mismo aviso dentro de 6 horas');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select pg_temp.check(jsonb_array_length(owner_health(:'ev')) >= 1, 'el dueño ve las alarmas de su fecha');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', true);
select pg_temp.check(pg_temp.err(format('select owner_health(%L)', :'ev')) like 'Solo un dueño%', 'un cliente no ve alarmas');
reset role;
select pg_temp.check(not has_function_privilege('authenticated', 'private.health_check()', 'execute'), 'nadie de afuera dispara la revisión');
rollback;
\echo 'OK: alarmas de negocio'
