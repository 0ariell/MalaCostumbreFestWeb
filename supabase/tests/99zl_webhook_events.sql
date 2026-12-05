\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
\echo 'Avisos de Mercado Pago: se guardan primero, repetido no hace nada (05/12, F3.2)'
begin;
-- Un aviso falso con la clave del verdadero: se guarda, pero no ocupa la clave.
select public.webhook_event_begin('mp', '555', 'payment', 'payment.updated', '123', '{"id":555}', 'invalida', 'firma_no_coincide') as fake \gset
select pg_temp.check((select status = 'firma_invalida' and event_key is null and error = 'firma_no_coincide' from private.webhook_events where id = (:'fake'::jsonb->>'id')::bigint), 'firma inválida: guardado sin clave');
-- El verdadero.
select public.webhook_event_begin('mp', '555', 'payment', 'payment.updated', '123', '{"id":555}', 'ok') as a \gset
select pg_temp.check((:'a'::jsonb->>'repetido')::boolean = false, 'primer aviso: se procesa');
-- Llega de nuevo mientras procesa (o después de un error): se reintenta.
select public.webhook_event_begin('mp', '555', 'payment', 'payment.updated', '123', '{"id":555}', 'ok') as b \gset
select pg_temp.check(:'b'::jsonb->>'id' = :'a'::jsonb->>'id' and (:'b'::jsonb->>'repetido')::boolean = false, 'sin terminar: se reintenta en la misma fila');
select public.webhook_event_finish((:'a'::jsonb->>'id')::bigint, 'error', null, 'MP no respondió');
select public.webhook_event_begin('mp', '555', 'payment', 'payment.updated', '123', '{"id":555}', 'ok') as c \gset
select pg_temp.check((:'c'::jsonb->>'repetido')::boolean = false, 'después de un error: se reintenta');
select public.webhook_event_finish((:'a'::jsonb->>'id')::bigint, 'procesado', '{"ok":true}');
select public.webhook_event_begin('mp', '555', 'payment', 'payment.updated', '123', '{"id":555}', 'ok') as d \gset
select pg_temp.check((:'d'::jsonb->>'repetido')::boolean, 'ya procesado: repetido, no hace nada');
select pg_temp.check((select attempts = 4 and status = 'procesado' and processed_at is not null from private.webhook_events where id = (:'a'::jsonb->>'id')::bigint), 'cuenta los intentos');
-- Sin clave (aviso viejo por query): siempre fila nueva.
select public.webhook_event_begin('mp', null, 'payment', null, '124', '{}', 'sin_clave') as e1 \gset
select public.webhook_event_begin('mp', '  ', 'payment', null, '124', '{}', 'sin_clave') as e2 \gset
select pg_temp.check(:'e1'::jsonb->>'id' <> :'e2'::jsonb->>'id', 'sin clave: no se deduplica');
do $$ begin perform public.webhook_event_finish(1, 'raro'); raise exception 'debió fallar'; exception when sqlstate '22023' then null; end $$;
-- Retención (decisión 007).
insert into private.webhook_events (event_key, signature, status, received_at) values
  ('viejo-ok', 'ok', 'procesado', now() - interval '60 days'),
  ('muy-viejo-ok', 'ok', 'procesado', now() - interval '100 days'),
  (null, 'invalida', 'firma_invalida', now() - interval '40 days');
select private.purge_technical_logs() as p \gset
select pg_temp.check((:'p'::jsonb->>'webhook_events')::int = 2, 'limpieza: borra los ignorados viejos y los procesados de más de 90 días');
select pg_temp.check(exists (select 1 from private.webhook_events where event_key = 'viejo-ok'), 'un procesado de 60 días se queda');
rollback;
-- Nadie de afuera los usa.
select pg_temp.check(not has_function_privilege('anon', 'public.webhook_event_begin(text,text,text,text,text,jsonb,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.webhook_event_begin(text,text,text,text,text,jsonb,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.webhook_event_finish(bigint,text,jsonb,text)', 'execute')
  and has_function_privilege('service_role', 'public.webhook_event_finish(bigint,text,jsonb,text)', 'execute'), 'solo el servidor');
select pg_temp.check(not has_table_privilege('authenticated', 'private.webhook_events', 'select'), 'la tabla es privada');
\echo 'OK: avisos de Mercado Pago guardados y sin repetir'
