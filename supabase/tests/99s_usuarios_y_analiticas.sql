-- Usuarios registrados y analíticas de la web.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set client '00000000-0000-0000-0000-000000000007'
\set other '00000000-0000-0000-0000-000000000008'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

begin;
\echo '99s. Analíticas: la web anota, solo los dueños leen'
set role anon;
select pg_temp.as_user(null);
select pg_temp.check(track_page_events(:'ev', 'visitante-cliente-1', 'sesion-cliente-1', 'celular',
  '[{"kind":"vista","path":"/","source":"Link de pública: juani"},{"kind":"clic","path":"/","target":"Agregar General","section":"entradas"},
    {"kind":"scroll","path":"/","target":"50"},{"kind":"vista","path":"/checkout"},{"kind":"hackeo","path":"/"}]') = 4, 'anota 4 y descarta lo raro');
select pg_temp.check(track_page_events(:'ev', 'x', 'sesion-cliente-1', 'celular', '[{"kind":"vista","path":"/"}]') = 0, 'visitante inválido no anota');
select pg_temp.check(track_page_events('e0000000-0000-0000-0000-0000000000ff', 'visitante-cliente-1', 'sesion-cliente-1', 'celular', '[{"kind":"vista","path":"/"}]') = 0, 'fiesta inexistente no anota');
select pg_temp.check(pg_temp.err('insert into page_events (event_id, visitor, session, kind, path) values (''e0000000-0000-0000-0000-000000000001'', ''aaaaaaaaaa'', ''bbbbbbbbbb'', ''vista'', ''/'')') like '%permission%', 'no se escribe directo');
select pg_temp.check(not exists (select 1 from page_events), 'anónimo no lee');
set role authenticated;
-- Alguien del equipo navega: no se cuenta (ni ese navegador).
select pg_temp.as_user(:'door');
select track_page_events(:'ev', 'visitante-puerta-1', 'sesion-puerta-1', 'compu', '[{"kind":"vista","path":"/"}]');
select pg_temp.as_user(:'client');
select track_page_events(:'ev', 'visitante-cliente-1', 'sesion-cliente-2', 'celular', '[{"kind":"vista","path":"/mi-cuenta","ago":2000}]');
select pg_temp.check(pg_temp.err(format('select site_analytics(%L, null, null, %L)', :'ev', 'dia')) like 'Sin permiso%', 'solo dueños ven analíticas');
select pg_temp.check(not exists (select 1 from page_events), 'quien no es dueño no lee');
select pg_temp.as_user(:'owner');
select site_analytics(:'ev', null, null, 'dia') as a \gset
select pg_temp.check((:'a'::jsonb->>'visitantes')::int = 1, 'un visitante (la puerta no cuenta)');
select pg_temp.check((:'a'::jsonb->>'sesiones')::int = 2, 'dos sesiones');
select pg_temp.check((:'a'::jsonb->>'vistas')::int = 3, 'tres vistas');
select pg_temp.check((:'a'::jsonb->>'con_cuenta')::int = 1, 'una con cuenta');
select pg_temp.check((:'a'::jsonb->'embudo'->>'eligieron')::int = 1 and (:'a'::jsonb->'embudo'->>'checkout')::int = 1, 'embudo');
select pg_temp.check(:'a'::jsonb->'fuentes' @> '[{"fuente":"Link de pública: juani"}]', 'fuente de la visita');
select pg_temp.check(:'a'::jsonb->'clics_top' @> '[{"target":"Agregar General","section":"entradas","clics":1}]', 'clics por parte');
select pg_temp.check(:'a'::jsonb->'scroll' @> '[{"path":"/","hasta":50,"visitantes":1}]', 'hasta dónde bajaron');
select pg_temp.check((:'a'::jsonb->'dispositivos'->>'celular')::int = 1, 'dispositivo');
select pg_temp.check((select user_id from page_events where path = '/mi-cuenta') = :'client', 'la visita queda a nombre de la cuenta');
reset role;
-- Límite: un navegador no puede llenar la tabla.
insert into page_events (event_id, visitor, session, kind, path) select :'ev', 'visitante-spam-1', 'sesion-spam-1', 'vista', '/' from generate_series(1, 600);
set role anon;
select pg_temp.check(track_page_events(:'ev', 'visitante-spam-1', 'sesion-spam-1', 'compu', '[{"kind":"vista","path":"/"}]') = 0, 'tope por navegador');
reset role;

\echo '99s. Usuarios registrados'
update orders set vibe = 'infiel' where buyer_id = :'client' and status = 'pagada';
select count(*) as reales from profiles p where not exists (select 1 from sandbox_accounts s where s.user_id = p.id) \gset
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check(pg_temp.err(format('select registered_users(%L)', :'ev')) like 'Sin permiso%', 'solo dueños ven usuarios');
select pg_temp.as_user(:'owner');
select registered_users(:'ev') as u \gset
select pg_temp.check(jsonb_array_length(:'u'::jsonb) = :reales, 'están todas las cuentas reales (sin las de prueba)');
select pg_temp.check((select (x->>'compras')::int >= 1 and (x->>'entradas')::int >= 1 and (x->>'gastado')::int > 0 from jsonb_array_elements(:'u'::jsonb) x where x->>'id' = :'client'), 'el cliente compró');
select pg_temp.check((select (x->>'vistas')::int = 1 and x->>'ultima_visita' is not null from jsonb_array_elements(:'u'::jsonb) x where x->>'id' = :'client'), 'sus visitas a la web');
select pg_temp.check((select x->>'bando' = 'infiel' from jsonb_array_elements(:'u'::jsonb) x where x->>'id' = :'client'), 'cornudo o infiel');
select pg_temp.check((select x->'bando' = 'null'::jsonb from jsonb_array_elements(:'u'::jsonb) x where x->>'id' = :'other'), 'sin elegir bando');
select pg_temp.check((select (x->>'compras')::int = 0 and (x->>'entradas')::int = 0 from jsonb_array_elements(:'u'::jsonb) x where x->>'id' = :'other'), 'otro no compró');
select pg_temp.check((select x->'roles' = '["owner"]'::jsonb from jsonb_array_elements(:'u'::jsonb) x where x->>'id' = :'owner'), 'roles del equipo');
select pg_temp.check((select x->'roles' = '[]'::jsonb from jsonb_array_elements(:'u'::jsonb) x where x->>'id' = :'client'), 'cliente no es equipo');
reset role;
rollback;
\echo '   OK'
