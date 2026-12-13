\set ON_ERROR_STOP on
-- F9.4 · decisión 019 (C): el texto de los mails recibidos se borra al año; lo reciente y los datos del negocio no se tocan.
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
begin;
insert into inbound_emails(event_id, provider_id, message_id, sender, recipients, cc, subject, text_body, html_body, received_at, attachment_count, attachments) values
  ('e0000000-0000-0000-0000-000000000001', 'p-viejo', 'm-viejo', 'Lucía <lucia@example.com>', '{hola@example.org}', '{otra@example.com}', 'Consulta', 'Mi DNI es 30111222', '<p>hola</p>', now() - interval '13 months', 1, '[{"filename":"dni.jpg"}]'),
  ('e0000000-0000-0000-0000-000000000001', 'p-nuevo', 'm-nuevo', 'Juan <juan@example.com>', '{hola@example.org}', '{}', 'Entradas', 'Hola', null, now() - interval '11 months', 0, '[]');
select (select count(*) from orders) as orders_antes, (select count(*) from profiles) as perfiles_antes \gset
select private.purge_technical_logs() as r \gset
select pg_temp.check((:'r'::jsonb->>'mails_recibidos')::int = 1, 'avisa cuántos mails borró');
select pg_temp.check(exists(select 1 from inbound_emails where provider_id = 'p-viejo' and sender = '[borrado]' and subject = ''
  and text_body = '' and html_body is null and cc = '{}' and attachments = '[]'::jsonb and attachment_count = 0), 'borra el texto del mail de hace más de un año');
select pg_temp.check(exists(select 1 from inbound_emails where provider_id = 'p-viejo' and recipients = '{hola@example.org}'), 'queda que llegó un mail a la casilla');
select pg_temp.check(exists(select 1 from inbound_emails where provider_id = 'p-nuevo' and text_body = 'Hola' and sender like 'Juan%'), 'no toca los de menos de un año');
select private.purge_technical_logs() as r2 \gset
select pg_temp.check((:'r2'::jsonb->>'mails_recibidos')::int = 0, 'la segunda vez no vuelve a tocar lo ya borrado');
select pg_temp.check((select count(*) from orders) = :orders_antes and (select count(*) from profiles) = :perfiles_antes, 'no toca compras ni cuentas');
rollback;
\echo 'OK: retención de mails recibidos'
