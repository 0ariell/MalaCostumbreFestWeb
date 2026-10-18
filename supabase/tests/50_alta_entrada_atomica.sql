\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;

\echo '50. Alta atómica de entrada y primera tanda'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select create_ticket_type_with_batch(:ev,'Atómica','general','',1,0,10,'Inicial',10000,20,0,false,null::int,''::text) as atomic_id \gset
reset role;
select pg_temp.check(exists(select 1 from ticket_types where id=:'atomic_id'),'crea el tipo');
select pg_temp.check((select count(*)=1 from batches where ticket_type_id=:'atomic_id'),'crea exactamente una tanda');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  perform create_ticket_type_with_batch('e0000000-0000-0000-0000-000000000001','No queda a medias','general','',1,0,10,'Fallida',0,20,0,false,null::int,''::text);
  raise exception 'FALLÓ: aceptó un precio inválido';
exception when check_violation then null; end $$;
reset role;
select pg_temp.check(not exists(select 1 from ticket_types where name='No queda a medias'),'el error de la tanda revierte el tipo');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform create_ticket_type_with_batch('e0000000-0000-0000-0000-000000000001','Sin permiso','general','',1,0,10,'Inicial',10000,20,0,false,null::int,''::text);
  raise exception 'FALLÓ: un no-owner creó una entrada';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.check(not exists(select 1 from ticket_types where name='Sin permiso'),'respeta RLS');
\echo 'OK: alta atómica y permisos'

