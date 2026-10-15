-- Pruebas de *_respaldos.sql
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
\echo '28. Respaldos'
select private.take_backup(:ev);
select pg_temp.check((select jsonb_array_length(data -> 'tickets') from private.backups order by taken_at desc limit 1) = (select count(*) from tickets where event_id = :ev), 'el respaldo diario tiene todas las entradas');
select pg_temp.check((select jsonb_array_length(data -> 'ticket_secrets') from private.backups order by taken_at desc limit 1) > 0, 'el respaldo diario guarda las claves de los QR');
do $$ begin for i in 1..16 loop perform private.take_backup('e0000000-0000-0000-0000-000000000001'); end loop; end $$;
select pg_temp.check((select count(*) from private.backups) = 1, 'el mismo día pisa su lugar (carrusel de 14, sin borrar)');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check(jsonb_array_length(backup_export(:ev) -> 'orders') = (select count(*) from orders where event_id = :ev), 'el dueño descarga todas las órdenes');
select pg_temp.check(not (backup_export(:ev) ? 'ticket_secrets'), 'la descarga no incluye claves de QR');
select pg_temp.check(backup_export(:ev) ?& array['payment_attempts','bar_closings','promoter_goals','promoter_payouts','benefits','benefit_links','event_invitations','regret_requests','mail_outbox'], 'incluye todos los módulos del evento');
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform backup_export('e0000000-0000-0000-0000-000000000001');
  raise exception 'FALLÓ: un organizador descargó el respaldo';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform * from private.backups;
  raise exception 'FALLÓ: se pudo leer la tabla de respaldos';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform private.event_snapshot('e0000000-0000-0000-0000-000000000001');
  raise exception 'FALLÓ: se pudo saltear el control de owner del respaldo';
exception when insufficient_privilege then null; end $$;
reset role;
\echo 'OK: respaldos diarios y descarga del dueño'
