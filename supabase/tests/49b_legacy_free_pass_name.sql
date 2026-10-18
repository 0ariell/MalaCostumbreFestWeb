\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;

\echo '49b. Un tipo legacy oculto debe quedar archivado para liberar el nombre'
insert into ticket_types (id,event_id,name,kind,people_per_unit,bar_credit,sort_order,active,sellable)
values ('70000000-0000-0000-0000-0000000000b1',:ev,'Free Pass','general',1,0,10,false,false)
on conflict (id) do nothing;
select private.archive_legacy_hidden_types();

select pg_temp.check((select archived_at is not null from ticket_types where id='70000000-0000-0000-0000-0000000000b1'),'la entrada legacy debe quedar archivada para liberar el nombre');

insert into ticket_types (id,event_id,name,kind,people_per_unit,bar_credit,sort_order)
values ('70000000-0000-0000-0000-0000000000b2',:ev,' free pass ','general',1,0,11);

select pg_temp.check((select array_agg(id::text) from ticket_types
  where event_id = :ev and lower(btrim(name)) = 'free pass' and archived_at is null) = array['70000000-0000-0000-0000-0000000000b2'],
  'el nombre se reutiliza: el único FREE PASS vigente es el nuevo');
\echo 'OK: legacy hidden entry archived and name reusable'
