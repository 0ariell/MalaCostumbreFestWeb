-- El dueño puede hacer todo lo que necesita (mismas operaciones que el panel), con sus permisos reales.
\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
\echo '31. Todo lo que hace un dueño desde el panel'
create temp table r (n serial, paso text, ok boolean);
grant all on r to authenticated; grant usage on sequence r_n_seq to authenticated;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$
declare ev uuid := 'e0000000-0000-0000-0000-000000000001'; tt uuid; b1 uuid; b2 uuid; pr uuid; ru uuid; cu uuid; inv uuid; n int; j jsonb;
begin
  update events set address = 'Prueba 123', doors_open = '00:30', capacity = 400 where id = ev; get diagnostics n = row_count;
  insert into r(paso, ok) values ('editar datos del evento', n = 1);
  update events set settings = settings || '{"mp_fee_pct": 6}'::jsonb where id = ev; get diagnostics n = row_count;
  insert into r(paso, ok) values ('editar ajustes de venta', n = 1);
  insert into ticket_types (event_id, name, kind, people_per_unit, bar_credit, max_per_order) values (ev, 'Prueba General', 'general', 1, 0, 10) returning id into tt;
  insert into r(paso, ok) values ('crear tipo de entrada', tt is not null);
  insert into batches (ticket_type_id, name, price, quota) values (tt, 'Preventa 1', 15000, 100) returning id into b1;
  insert into batches (ticket_type_id, name, price, quota) values (tt, 'Preventa 2', 18000, 100) returning id into b2;
  insert into r(paso, ok) values ('crear tandas (orden 1 y 2 por la base)', (select array_agg(sort_order order by name) from batches where ticket_type_id = tt) = '{1,2}');
  update batches set price = 16000, quota = 120 where id = b1; get diagnostics n = row_count;
  insert into r(paso, ok) values ('cambiar precio y cupo de tanda', n = 1);
  update ticket_types set description = 'desc', max_per_order = 8 where id = tt; get diagnostics n = row_count;
  insert into r(paso, ok) values ('editar tipo de entrada', n = 1);
  -- Borrar va por función (DESIGN.md "CRUD + archivar"): el DELETE directo ya no borra nada.
  delete from batches where id = b2; get diagnostics n = row_count;
  insert into r(paso, ok) values ('sin DELETE directo de tandas', n = 0);
  perform public.owner_delete_batch(b2);
  insert into r(paso, ok) values ('borrar tanda sin ventas', not exists (select 1 from batches where id = b2));
  insert into bar_products (event_id, name, category, price) values (ev, 'Prueba Fernet', 'tragos', 6000) returning id into pr;
  update bar_products set price = 6500, active = false where id = pr; get diagnostics n = row_count;
  insert into r(paso, ok) values ('carta: crear y editar producto', n = 1);
  delete from bar_products where id = pr; get diagnostics n = row_count;
  insert into r(paso, ok) values ('carta: sin DELETE directo', n = 0);
  perform public.owner_delete_bar_product(pr);
  insert into r(paso, ok) values ('carta: borrar producto', not exists (select 1 from bar_products where id = pr));
  insert into commission_rules (event_id, name, beneficiary, calc, tiers) values (ev, 'Prueba regla', 'rrpp', 'porcentaje', '[{"from":0,"value":10}]') returning id into ru;
  update commission_rules set tiers = '[{"from":0,"value":12}]' where id = ru;
  delete from commission_rules where id = ru; get diagnostics n = row_count;
  insert into r(paso, ok) values ('comisiones: crear, editar y borrar regla', n = 1);
  insert into coupons (event_id, code, kind, value, max_uses) values (ev, 'PRUEBA10', 'porcentaje', 10, 100) returning id into cu;
  delete from coupons where id = cu; get diagnostics n = row_count;
  insert into r(paso, ok) values ('cupones: crear y borrar', n = 1);
  insert into blacklist (event_id, dni, name, reason) values (ev, '30999888', 'Prueba', 'test');
  delete from blacklist where event_id = ev and dni = '30999888'; get diagnostics n = row_count;
  insert into r(paso, ok) values ('bloquear y desbloquear DNI', n = 1);
  insert into event_invitations (event_id, email, name, role) values (ev, 'prueba.publica@example.com', 'Prueba', 'rrpp') returning id into inv;
  insert into r(paso, ok) values ('invitar a alguien sin cuenta (queda pendiente)', (select accepted_at is null from event_invitations where id = inv));
  perform owner_cancel_invitation(inv);  -- ya no hay DELETE directo: pasa por la función auditada
  insert into r(paso, ok) values ('cancelar invitación', not exists (select 1 from event_invitations where id = inv));
  update event_roles set active = false where user_id = '00000000-0000-0000-0000-000000000006' and event_id = ev; get diagnostics n = row_count;
  update event_roles set active = true where user_id = '00000000-0000-0000-0000-000000000006' and event_id = ev;
  insert into r(paso, ok) values ('quitar y devolver acceso', n = 1);
  update promoters set guest_quota = 3 where user_id = '00000000-0000-0000-0000-000000000003'; get diagnostics n = row_count;
  insert into r(paso, ok) values ('ajustar límites de una pública', n = 1);
  begin
    update event_roles set active = false where event_id = ev and role = 'owner';
    insert into r(paso, ok) values ('nunca quedarse sin dueño', false);
  exception when sqlstate 'MC401' then insert into r(paso, ok) values ('nunca quedarse sin dueño (bloqueado)', true); end;
  perform public.owner_delete_ticket_type(tt, 'Prueba General');
  insert into r(paso, ok) values ('borrar tipo de entrada sin ventas', not exists (select 1 from ticket_types where id = tt));
  begin
    perform public.owner_delete_ticket_type('70000000-0000-0000-0000-000000000001', (select name from ticket_types where id = '70000000-0000-0000-0000-000000000001'));
    insert into r(paso, ok) values ('no borra entradas con ventas', false);
  exception when invalid_parameter_value then insert into r(paso, ok) values ('no borra entradas con ventas (bloqueado)', true); end;
  j := public.backup_export(ev);
  insert into r(paso, ok) values ('descargar copia de seguridad', j ? 'orders' and not (j ? 'ticket_secrets'));
  j := public.sync_markers(ev);
  insert into r(paso, ok) values ('sincronización (marcadores)', j ? 'event_invitations');
  insert into r(paso, ok) values ('ve el historial de cambios', (select count(*) from audit_log where event_id = ev) > 0);
end $$;
reset role;
select n, paso, case when ok then 'OK' else 'FALLÓ' end as resultado from r order by n;
do $$ begin if exists (select 1 from r where not ok) then raise exception 'FALLÓ: alguna acción del dueño no funciona'; end if; end $$;
\echo 'OK: el dueño puede hacer todo lo del panel'
