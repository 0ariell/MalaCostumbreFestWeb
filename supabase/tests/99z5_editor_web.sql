\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Editor de la web: borrador, publicar, versiones'
set role anon;
select pg_temp.check((web_public(:'ev'::uuid)->'marca') = 'null'::jsonb, 'sin nada publicado');
select pg_temp.check(pg_temp.err('select * from web_content') like '%permission denied%' or (select count(*) from web_content) = 0, 'anon no lee la tabla');
set role authenticated;
select set_config('request.jwt.claim.sub', :'c1', false);
select pg_temp.check(pg_temp.err($q$select owner_web_save('marca', '{"a":1}')$q$) like 'Solo un dueño%', 'solo dueños guardan');
select pg_temp.check(pg_temp.err($q$select owner_web_get('marca')$q$) like 'Solo un dueño%', 'solo dueños leen');
select set_config('request.jwt.claim.sub', :'owner', false);
select pg_temp.check(pg_temp.err($q$select owner_web_save('e0000000-0000-0000-0000-00000000ffff', '{}')$q$) like 'No encontramos%', 'fecha inexistente');
select pg_temp.check(pg_temp.err($q$select owner_web_save('marca', '[1]')$q$) like 'El contenido%', 'solo objetos');
select pg_temp.check(pg_temp.err($q$select owner_web_publish('marca')$q$) like 'No hay cambios%', 'nada para publicar');
select owner_web_save('marca', '{"v":1}');
select owner_web_save(:'ev', '{"tagline":"hola"}');
select pg_temp.check((owner_web_get('marca')->'draft'->>'v') = '1', 'borrador guardado');
select pg_temp.check((web_public(:'ev'::uuid)->'marca') = 'null'::jsonb, 'borrador no se ve en la web');
select owner_web_publish('marca');
select owner_web_publish(:'ev');
select pg_temp.check((web_public(:'ev'::uuid)->'marca'->>'v') = '1', 'marca publicada');
select pg_temp.check((web_public(:'ev'::uuid)->'fecha'->>'tagline') = 'hola', 'fecha publicada');
select pg_temp.check((owner_web_get('marca')->'draft') = 'null'::jsonb, 'borrador vacío tras publicar');
select owner_web_save('marca', '{"v":2}');
select owner_web_publish('marca');
select pg_temp.check(jsonb_array_length(owner_web_get('marca')->'versions') = 2, 'dos versiones');
select owner_web_restore(((owner_web_get('marca')->'versions'->1->>'id'))::bigint);
select pg_temp.check((owner_web_get('marca')->'draft'->>'v') = '1', 'volver a una versión la deja en borrador');
select pg_temp.check((web_public(null)->'marca'->>'v') = '2', 'la web sigue con lo publicado');
select owner_web_discard('marca');
select pg_temp.check((owner_web_get('marca')->'draft') = 'null'::jsonb, 'descartar');
reset role;
select pg_temp.check((select count(*) from audit_log where action = 'web.publicar') = 3, 'auditado');
\echo 'OK: editor de la web'
