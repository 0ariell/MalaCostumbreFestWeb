\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set a '00000000-0000-0000-0000-000000000003'
\set puerta '00000000-0000-0000-0000-000000000005'
\set cli '00000000-0000-0000-0000-000000000007'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
\echo 'Datos internos: comisión y ajustes solo para dueños (25/12)'
begin;
update events set status = 'en_venta' where id = :'ev';
update event_roles set active = true where event_id = :'ev' and user_id in (:'owner', :'org', :'a', :'puerta');
delete from event_roles where user_id = :'cli' and role <> 'cliente';
delete from event_private where event_id = :'ev';

-- El dueño guarda como siempre, por los mismos caminos que usa el panel.
set local role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select patch_event_settings(:'ev', '{"mp_fee_pct":6.5,"goal_mode":"acumulado","goal_basis":"ingresadas"}');
select patch_event_settings(:'ev', '{"transfer_alias":"mi.alias"}');
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order) values (:'ev', 'Mesa interna', 'mesa', '', 1, 0, 5) returning id as mesa \gset
select pg_temp.check((select commission_pct = 10 from ticket_type_private where ticket_type_id = :'mesa'), 'una mesa nueva arranca con 10 %');
update ticket_types set commission_pct = 0 where id = :'mesa';
select pg_temp.check((select commission_pct = 0 from ticket_type_private where ticket_type_id = :'mesa'), '0 % no es lo mismo que vacío');
update ticket_types set commission_pct = 12.5 where id = :'mesa';
update ticket_types set name = 'Mesa interna 2', active = true where id = :'mesa';
select pg_temp.check((select commission_pct = 12.5 from ticket_type_private where ticket_type_id = :'mesa'), 'cambiar otra cosa no toca la comisión');
select pg_temp.check((select mp_fee_pct = 6.5 and goal_mode = 'acumulado' and goal_basis = 'ingresadas' from event_private where event_id = :'ev'), 'guardar el alias no toca los internos');
select pg_temp.check((select count(*) from audit_log where entity = 'ticket_types' and entity_id = :'mesa' and detail->'cambios'->'commission_pct' = '[0, 12.5]'::jsonb) = 1, 'el cambio de comisión queda en el historial');
select pg_temp.check(exists (select 1 from audit_log where entity = 'events' and entity_id = :'ev' and detail->'cambios'->'settings'->1->>'mp_fee_pct' = '6.5'), 'y el de Mercado Pago');
select pg_temp.check(promoter_board(:'ev')->>'mode' = 'acumulado' and promoter_board(:'ev')->>'basis' = 'ingresadas', 'el tablero usa los ajustes');
select pg_temp.check(pg_temp.err(format('update ticket_type_private set commission_pct = 1 where ticket_type_id = %L', :'mesa')) <> 'SIN ERROR', 'no se escribe directo');

select pg_temp.check(pg_temp.err(format('update ticket_types set commission_pct = %s where id = %L', v, :'mesa')) like '%violates check%', 'fuera de 0 a 100 no entra: ' || v) from unnest(array[150, -1]) v;
select pg_temp.check(pg_temp.err(format('insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, commission_pct) values (%L, ''Mal'', ''general'', '''', 1, 0, 5, 150)', :'ev')) like '%violates check%', 'ni en un alta');

-- Pidiendo las tablas directo, ya no está para nadie.
select pg_temp.check(not exists (select 1 from ticket_types where commission_pct is not null) and not exists (select 1 from events where settings ?| array['mp_fee_pct', 'goal_mode', 'goal_basis']), 'las tablas públicas quedan sin internos');
set local role anon;
select pg_temp.check((select count(*) from ticket_types where commission_pct is not null) = 0 and not exists (select 1 from events where settings ?| array['mp_fee_pct', 'goal_mode', 'goal_basis']), 'sin cuenta no lee internos');
select pg_temp.check((select settings->>'transfer_alias' = 'mi.alias' from events where id = :'ev'), 'lo que necesita la compra sigue');
select pg_temp.check(pg_temp.err('select * from ticket_type_private') like 'permission denied%' and pg_temp.err('select * from event_private') like 'permission denied%', 'sin cuenta no entra a las tablas internas');
set local role authenticated;
select set_config('request.jwt.claim.sub', u, true), pg_temp.check((select count(*) from ticket_type_private) = 0 and (select count(*) from event_private) = 0, 'no ve internos: ' || u)
  from unnest(array[:'cli', :'a', :'org', :'puerta']) u;
reset role;

-- Pasar a adicional limpia la comisión aunque no se mande; la restricción no deja que vuelva a la tabla pública.
update ticket_types set sector = 'extra' where id = :'mesa';
select pg_temp.check(private.type_commission(:'mesa') is null, 'un adicional no lleva comisión');
select pg_temp.check((select count(*) from audit_log where entity_id = :'mesa' and detail->'cambios'->'commission_pct' = '[12.5, null]'::jsonb) = 1, 'y queda en el historial');
alter table ticket_types disable trigger ticket_types_private_commission;
select pg_temp.check(pg_temp.err(format('update ticket_types set commission_pct = 5 where id = %L', :'mesa')) like '%ticket_types_sin_comision%', 'la restricción frena');
alter table ticket_types enable trigger ticket_types_private_commission;

-- Fecha nueva copiada, respaldo y borrado en cascada.
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, commission_pct) values (:'ev', 'VIP cero', 'vip', '', 1, 0, 5, 0), (:'ev', 'Común 7', 'general', '', 1, 0, 5, 7);
set local role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_create_event(:'ev', jsonb_build_object('name', 'Copia interna', 'starts_at', now() + interval '60 days')) as nueva \gset
select pg_temp.check((select mp_fee_pct = 6.5 and goal_mode = 'acumulado' from event_private where event_id = :'nueva'), 'la fecha nueva copia los ajustes');
select pg_temp.check((select p.commission_pct = 0 from ticket_type_private p join ticket_types t on t.id = p.ticket_type_id where t.event_id = :'nueva' and t.name = 'VIP cero')
  and (select p.commission_pct = 7 from ticket_type_private p join ticket_types t on t.id = p.ticket_type_id where t.event_id = :'nueva' and t.name = 'Común 7'), 'y las comisiones, sin volver a 10');
select pg_temp.check(jsonb_array_length(backup_export(:'ev')->'event_private') = 1 and jsonb_array_length(backup_export(:'ev')->'ticket_type_private') >= 2, 'el respaldo los incluye');
reset role;
insert into ticket_types (id, event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, commission_pct)
  select id, event_id, 'Repetida', 'general', '', 1, 0, 5, 99 from ticket_types where event_id = :'nueva' and name = 'Común 7' on conflict do nothing;
select pg_temp.check((select p.commission_pct = 7 from ticket_type_private p join ticket_types t on t.id = p.ticket_type_id where t.event_id = :'nueva' and t.name = 'Común 7'), 'un alta que no entra no pisa la comisión');
delete from ticket_types where event_id = :'nueva' and name = 'Común 7';
select pg_temp.check(not exists (select 1 from ticket_type_private p where not exists (select 1 from ticket_types t where t.id = p.ticket_type_id)), 'al borrar una entrada se va su comisión');

-- Borrar la cuenta de una pública sigue frenando si se le debe comisión.
update events set status = 'finalizado' where id = :'ev';
delete from promoter_goals where event_id = :'ev';
delete from promoter_payouts where promoter_id = :'a';
update ticket_types set commission_pct = 0 where sector is distinct from 'extra';
select pg_temp.check(not private.account_delete_blockers(:'a') @> '[{"code":"comision"}]', 'sin comisión no debe nada');
update ticket_types set commission_pct = 10 where id in (select i.ticket_type_id from order_items i join orders o on o.id = i.order_id where o.promoter_id = :'a' and o.status = 'pagada');
select pg_temp.check(private.account_delete_blockers(:'a') @> '[{"code":"comision"}]', 'con comisión sin liquidar no se borra la cuenta');
rollback;
\echo 'OK: datos internos'
