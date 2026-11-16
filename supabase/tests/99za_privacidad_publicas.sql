\set ON_ERROR_STOP on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set a '00000000-0000-0000-0000-000000000003'
\set b '00000000-0000-0000-0000-000000000004'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
begin;
update events set status='en_venta' where id=:'ev';
update event_roles set active=true where event_id=:'ev' and user_id in (:'a',:'b',:'org');
update event_roles set parent_id=case when user_id=:'a' then :'org'::uuid else null end
  where event_id=:'ev' and role='rrpp' and user_id in (:'a',:'b');
set role authenticated;
select set_config('request.jwt.claim.sub',:'owner',true);
select promoter_board(:'ev') as full_board \gset
select pg_temp.check(jsonb_array_length(:'full_board'::jsonb->'rows')>=2,'dueño conserva todas las públicas');
select pg_temp.check((select count(*)>0 from batches),'dueño conserva el inventario real');
select pg_temp.check(vibe_counts(:'ev') ? 'cornudo','dueño conserva los totales privados');
select set_config('request.jwt.claim.sub',:'a',true);
select promoter_board(:'ev') as own_board \gset
select pg_temp.check(jsonb_array_length(:'own_board'::jsonb->'rows')=1,'pública solo recibe su fila, sin ranking');
select pg_temp.check(:'own_board'::jsonb#>>'{rows,0,promoter_id}'=:'a','la fila es suya');
select pg_temp.check((:'own_board'::jsonb#>'{rows,0}')-'me'=(select r-'me' from jsonb_array_elements(:'full_board'::jsonb->'rows') r where r->>'promoter_id'=:'a'),'comisiones, objetivos y ventas propias no cambian');
select pg_temp.check(not exists(select 1 from orders where promoter_id=:'b' and buyer_id<>:'a'),'RLS no devuelve ventas de otra pública');
select pg_temp.check(not exists(select 1 from tickets where owner_id<>:'a'),'RLS no devuelve entradas ajenas');
select pg_temp.check((select count(*)=0 from batches),'sin acceso al inventario real por REST');
select pg_temp.check(jsonb_array_length(catalog_batches(:'ev'))>0,'sigue viendo el catálogo de compra');
select pg_temp.check(not exists(select 1 from jsonb_array_elements(catalog_batches(:'ev')) x where x ?| array['sold','reserved','quota']),'el catálogo no expone contadores');
select pg_temp.check(not exists(select 1 from jsonb_array_elements(my_bootstrap(:'ev')->'batches') x where x ?| array['sold','reserved','quota']),'my_bootstrap tampoco expone contadores');
select pg_temp.check(pg_temp.err(format('select vibe_counts(%L)',:'ev')) like '%dueño%','pública no consulta totales generales');
select pg_temp.check(pg_temp.err(format('select transactions_overview(%L,%L)',:'ev','entradas')) like 'Sin permiso%','pública no consulta transacciones generales');
select pg_temp.check((sync_markers(:'ev')->>'orders')= (select concat(max(updated_at),'|',count(*)) from orders where event_id=:'ev'),'marcadores de ventas respetan RLS');
select set_config('request.jwt.claim.sub',:'b',true);
select pg_temp.check(not exists(select 1 from jsonb_array_elements(promoter_board(:'ev')->'rows') r where r->>'promoter_id'<>:'b'),'la otra pública tampoco ve filas ajenas');
select set_config('request.jwt.claim.sub',:'org',true);
select pg_temp.check(not exists(select 1 from jsonb_array_elements(promoter_board(:'ev')->'rows') r where r->>'promoter_id' not in (:'org',:'a')),'organizador ve solo su equipo asignado');
reset role;
set role anon;
select pg_temp.check((select count(*)=0 from batches),'visitante no puede reconstruir el total desde inventario');
select pg_temp.check(jsonb_array_length(ticket_catalog(:'ev'))=1,'catálogo público disponible');
select pg_temp.check(not exists(select 1 from jsonb_array_elements(ticket_catalog(:'ev')->0->'ticket_types') t cross join jsonb_array_elements(t->'batches') b where b ?| array['sold','reserved','quota']),'catálogo anidado sin contadores');
select pg_temp.check(pg_temp.err(format('select vibe_counts(%L)',:'ev'))<>'SIN ERROR','sin sesión no se puede leer el contador');
reset role;
rollback;
\echo 'OK: privacidad de públicas y sin contadores públicos de ventas'
