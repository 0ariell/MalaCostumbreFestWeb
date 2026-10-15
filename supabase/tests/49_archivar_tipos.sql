\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;

\echo '49. Archivar conserva el historial y permite reutilizar el nombre'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
update ticket_types set active=false, sellable=false, archived_at=now()
where id='70000000-0000-0000-0000-0000000000a1';
insert into ticket_types (id,event_id,name,kind,people_per_unit,bar_credit,sort_order)
values ('70000000-0000-0000-0000-0000000000a2',:ev,'  vip  ','vip',1,0,10);
do $$ begin
  update ticket_types set archived_at=null where id='70000000-0000-0000-0000-0000000000a1';
  raise exception 'FALLÓ: recuperó un nombre que ya estaba en uso';
exception when unique_violation then null; end $$;
reset role;
select pg_temp.check((select archived_at is not null from ticket_types where id='70000000-0000-0000-0000-0000000000a1'),'el original queda archivado');
select pg_temp.check(exists(select 1 from batches where ticket_type_id='70000000-0000-0000-0000-0000000000a1'),'archivar conserva sus tandas');
\echo 'OK: archivado histórico y nombre reutilizable'

