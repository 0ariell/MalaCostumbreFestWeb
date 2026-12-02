\set ON_ERROR_STOP on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set a '00000000-0000-0000-0000-000000000003'
\set extra '00000000-0000-0000-0000-0000000000f9'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
-- 02/12/2026: las tandas (con sold/reserved/quota) solo las lee el equipo; el catálogo público sigue igual.
begin;
update events set status='en_venta' where id=:'ev';
update event_roles set active=true where event_id=:'ev' and user_id=:'a';
set role authenticated;
select set_config('request.jwt.claim.sub',:'owner',true);
select pg_temp.check((select count(*)>0 from batches b join ticket_types t on t.id=b.ticket_type_id where t.event_id=:'ev'),'el dueño ve las tandas');
select set_config('request.jwt.claim.sub',:'a',true);
select pg_temp.check((select count(*)>0 from batches b join ticket_types t on t.id=b.ticket_type_id where t.event_id=:'ev'),'una pública activa ve las tandas');
select set_config('request.jwt.claim.sub',:'extra',true);
select pg_temp.check(not exists(select 1 from batches),'alguien sin rol (cliente) no lee la tabla de tandas');
select pg_temp.check(jsonb_array_length(catalog_batches(:'ev'))>0,'el cliente sigue viendo el catálogo de compra');
reset role;
update event_roles set active=false where event_id=:'ev' and user_id=:'a';
set role authenticated;
select set_config('request.jwt.claim.sub',:'a',true);
select pg_temp.check(not exists(select 1 from batches),'una pública dada de baja deja de leer las tandas');
reset role;
set role anon;
select pg_temp.check(not exists(select 1 from batches),'sin cuenta no se lee la tabla de tandas');
select pg_temp.check(jsonb_array_length(ticket_catalog(:'ev')->0->'ticket_types')>0,'sin cuenta el catálogo público sigue andando');
select pg_temp.check(exists(select 1 from jsonb_array_elements(ticket_catalog(:'ev')->0->'ticket_types') t cross join jsonb_array_elements(t->'batches') b),'el catálogo público trae tandas');
reset role;
rollback;
\echo 'OK: tandas privadas (solo el equipo lee la tabla; catálogo público intacto)'
