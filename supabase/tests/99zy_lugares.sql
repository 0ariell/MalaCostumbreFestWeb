-- F6.4: lugares guardados. Guardar el lugar de una fecha y cargarlo en otra: entradas, tandas, plano y topes.
begin;
insert into public.events (id, name, starts_at, venue, address, capacity, status, settings)
values ('fc000000-0000-4000-8000-000000000001', 'Origen', now() + interval '1 day', 'Club Uno', 'Calle 1', 300, 'en_venta',
        '{"sector_capacity":{"comun":250,"vip":50}}'),
       ('fc000000-0000-4000-8000-000000000002', 'Nueva', now() + interval '20 days', 'Club Uno', 'Calle 1', 300, 'borrador', '{}'),
       ('fc000000-0000-4000-8000-000000000003', 'Ajena', now() + interval '30 days', 'Otro', '', 100, 'borrador', '{}');
-- Sin repartir el rol a las demás fechas abiertas (así la "Ajena" no tiene a este dueño).
select set_config('mc.copiando_fecha', '1', true);
insert into public.event_roles (event_id, user_id, role)
values ('fc000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'owner'),
       ('fc000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', 'owner');
insert into public.ticket_types (id, event_id, name, kind, people_per_unit, max_per_order, sector, vip, bar_credit, detail)
values ('fc000000-0000-4000-8000-000000000011', 'fc000000-0000-4000-8000-000000000001', 'General', 'general', 1, 6, 'comun', false, 0, ''),
       ('fc000000-0000-4000-8000-000000000012', 'fc000000-0000-4000-8000-000000000001', 'MESA 1', 'mesa', 8, 1, 'vip', true, 100000, 'Sillón'),
       ('fc000000-0000-4000-8000-000000000013', 'fc000000-0000-4000-8000-000000000001', 'Vieja', 'mesa', 8, 1, 'vip', true, 0, '');
select set_config('mc.copiando_fecha', '', true);
update public.ticket_types set archived_at = now() where id = 'fc000000-0000-4000-8000-000000000013';
insert into public.batches (ticket_type_id, name, price, quota, sold, service_fee, entry_until)
values ('fc000000-0000-4000-8000-000000000011', 'Preventa', 10000, 200, 150, 500, '02:30'),
       ('fc000000-0000-4000-8000-000000000011', 'General', 15000, 100, 0, 500, null),
       ('fc000000-0000-4000-8000-000000000012', 'Mesa', 200000, 1, 1, 0, null);
update public.events set settings = settings || '{"venue_plan":{"layout":"image","image":"/brand/mapa-vinicius.jpg","ratio":0.473,"tables":[
  {"id":"a","n":"1","x":10,"y":20,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"fc000000-0000-4000-8000-000000000012"},
  {"id":"b","n":"X","x":30,"y":40,"w":8,"h":8,"shape":"round","ticketTypeId":"fc000000-0000-4000-8000-000000000013"},
  {"id":"c","n":"DJ","x":50,"y":10,"w":8,"h":8,"shape":"round"}]}}'::jsonb
 where id = 'fc000000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);

do $$
declare v uuid; v2 uuid; l jsonb; ev public.events; n int; plan jsonb; mesa uuid;
begin
  v := public.owner_save_venue('fc000000-0000-4000-8000-000000000001', '  Club Uno ');
  -- Guardar otra vez con el mismo nombre (distinto uso de mayúsculas) actualiza el mismo lugar.
  v2 := public.owner_save_venue('fc000000-0000-4000-8000-000000000001', 'club uno');
  if v <> v2 then raise exception 'Se duplicó el lugar en vez de actualizarlo'; end if;
  l := public.owner_venues();
  if jsonb_array_length(l) <> 1 or l->0->>'name' <> 'Club Uno' or (l->0->>'types')::int <> 2 or (l->0->>'mesas')::int <> 1
     or (l->0->>'plan')::boolean is not true or (l->0->>'capacity')::int <> 300 then
    raise exception 'Lista de lugares mal: %', l; end if;

  perform public.owner_apply_venue('fc000000-0000-4000-8000-000000000002', v);
  -- Entradas: las dos que no estaban archivadas, en el mismo orden, con sus tandas y sin ventas.
  select count(*) into n from public.ticket_types where event_id = 'fc000000-0000-4000-8000-000000000002';
  if n <> 2 then raise exception 'Se esperaban 2 entradas, hay %', n; end if;
  if (select string_agg(name, ',' order by sort_order) from public.ticket_types where event_id = 'fc000000-0000-4000-8000-000000000002') <> 'General,MESA 1' then
    raise exception 'Orden o nombres de entradas mal'; end if;
  if (select string_agg(b.name || ':' || b.price || ':' || b.quota || ':' || b.sold || ':' || b.service_fee || ':' || coalesce(b.entry_until, '-'), ',' order by t.sort_order, b.sort_order)
        from public.batches b join public.ticket_types t on t.id = b.ticket_type_id where t.event_id = 'fc000000-0000-4000-8000-000000000002')
     <> 'Preventa:10000:200:0:500:02:30,General:15000:100:0:500:-,Mesa:200000:1:0:0:-' then
    raise exception 'Tandas mal copiadas'; end if;
  select id into mesa from public.ticket_types where event_id = 'fc000000-0000-4000-8000-000000000002' and kind = 'mesa';
  if (select bar_credit from public.ticket_types where id = mesa) <> 100000 or (select detail from public.ticket_types where id = mesa) <> 'Sillón' then
    raise exception 'Datos de la mesa mal copiados'; end if;
  -- Plano: la mesa 1 apunta a la entrada nueva; la de la entrada archivada y la de dibujo quedan sin entrada.
  select * into ev from public.events where id = 'fc000000-0000-4000-8000-000000000002';
  plan := ev.settings->'venue_plan';
  if plan->>'image' <> '/brand/mapa-vinicius.jpg' or jsonb_array_length(plan->'tables') <> 3
     or plan->'tables'->0->>'ticketTypeId' <> mesa::text or plan->'tables'->1 ? 'ticketTypeId' or plan->'tables'->2 ? 'ticketTypeId'
     or plan->'tables'->1->>'shape' <> 'round' then
    raise exception 'Plano mal cargado: %', plan; end if;
  if ev.settings->'sector_capacity' <> '{"comun":250,"vip":50}'::jsonb then raise exception 'Topes por sector mal'; end if;
  -- El plano cargado pasa la validación de siempre (el panel lo puede volver a guardar).
  perform public.patch_event_settings('fc000000-0000-4000-8000-000000000002', jsonb_build_object('venue_plan', plan));

  -- Una fecha que ya tiene entradas no se pisa.
  begin
    perform public.owner_apply_venue('fc000000-0000-4000-8000-000000000002', v);
    raise exception 'Se cargó un lugar en una fecha con entradas';
  exception when invalid_parameter_value then null;
  end;
  -- Nombre vacío y lugar inexistente: no.
  begin
    perform public.owner_save_venue('fc000000-0000-4000-8000-000000000001', '   ');
    raise exception 'Se guardó un lugar sin nombre';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.owner_delete_venue(gen_random_uuid());
    raise exception 'Se borró un lugar que no existe';
  exception when invalid_parameter_value then null;
  end;
  -- En una fecha de la que no es dueño, no.
  begin
    perform public.owner_apply_venue('fc000000-0000-4000-8000-000000000003', v);
    raise exception 'Se cargó un lugar en una fecha ajena';
  exception when insufficient_privilege then null;
  end;
  -- Nadie lee la tabla directo.
  begin
    perform 1 from public.venues;
    raise exception 'Se leyó la tabla de lugares directo';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Alguien que no es dueño de ninguna fecha no ve, no guarda ni borra lugares.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
do $$ begin
  begin perform public.owner_venues(); raise exception 'Vio los lugares sin ser dueño';
  exception when insufficient_privilege then null; end;
  begin perform public.owner_save_venue('fc000000-0000-4000-8000-000000000001', 'Club Uno'); raise exception 'Guardó sin ser dueño';
  exception when insufficient_privilege then null; end;
  begin perform public.owner_delete_venue((select gen_random_uuid())); raise exception 'Borró sin ser dueño';
  exception when insufficient_privilege then null; end;
end $$;

-- El dueño borra el lugar; la fecha creada desde él no cambia.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
do $$ declare v uuid := (public.owner_venues()->0->>'id')::uuid;
begin
  perform public.owner_delete_venue(v);
  if jsonb_array_length(public.owner_venues()) <> 0 then raise exception 'No se borró el lugar'; end if;
  if (select count(*) from public.ticket_types where event_id = 'fc000000-0000-4000-8000-000000000002') <> 2 then
    raise exception 'Borrar el lugar tocó la fecha'; end if;
end $$;
rollback;
