begin;
insert into public.events (id, name, starts_at, ends_at, venue, capacity, status, settings)
values ('aa000000-0000-4000-8000-000000000021', 'Venta prueba', now() + interval '1 day',
  now() + interval '2 days', 'Club prueba', 16, 'en_venta',
  '{"transfer_alias":"club.prueba","sector_capacity":{"vip":8}}');
insert into public.event_roles (event_id, user_id, role)
values ('aa000000-0000-4000-8000-000000000021', '00000000-0000-0000-0000-000000000001', 'owner');
insert into public.ticket_types (id, event_id, name, kind, people_per_unit, max_per_order, sector)
values ('aa000000-0000-4000-8000-000000000022', 'aa000000-0000-4000-8000-000000000021', 'Mesa', 'mesa', 8, 3, 'vip');
insert into public.batches (id, ticket_type_id, name, price, quota)
values ('aa000000-0000-4000-8000-000000000023', 'aa000000-0000-4000-8000-000000000022', 'Tanda 1', 5000, 4);

set local role service_role;
do $$
declare
  person uuid := '00000000-0000-0000-0000-000000000001';
  attempt uuid := 'aa000000-0000-4000-8000-000000000024';
  event_id_value uuid := 'aa000000-0000-4000-8000-000000000021';
  req jsonb := '{"event_id":"aa000000-0000-4000-8000-000000000021","items":[{"ticket_type_id":"aa000000-0000-4000-8000-000000000022","quantity":1}],"buyer":{"name":"Persona Prueba","dni":"43888888","email":"prueba@example.com"},"method":"transferencia","expected_total":5000}';
  first_result jsonb;
begin
  if public.event_sale_offer(event_id_value)->0->>'maxUnits' is distinct from '1' then raise exception 'La oferta debe respetar el cupo VIP'; end if;
  begin
    perform public.start_checkout_attempt(person, attempt, req || '{"expected_total":1}');
    raise exception 'Se reservó un total distinto del mostrado';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Cambió el total%' then raise; end if;
  end;
  first_result := public.start_checkout_attempt(person, attempt, req);
  if first_result->'transfer'->>'alias' is distinct from 'club.prueba' then raise exception 'Falta el resultado de la transferencia'; end if;
  if public.start_checkout_attempt(person, attempt, req) is distinct from first_result then raise exception 'El reintento cambió el resultado'; end if;
  if (select count(*) from public.orders where event_id = event_id_value) <> 1 then raise exception 'Se duplicó la orden'; end if;
  if public.event_sale_offer(event_id_value)->0->>'reason' is distinct from 'sin_cupo' then raise exception 'La oferta sigue con cupo'; end if;
  begin
    perform public.start_checkout_attempt(person, attempt, req || '{"method":"mp"}');
    raise exception 'Se reutilizó la clave para otro pedido';
  exception when invalid_parameter_value then
    if sqlerrm not like 'El carrito cambió%' then raise; end if;
  end;
end $$;
reset role;

update public.events set status = 'finalizado' where id = 'aa000000-0000-4000-8000-000000000021';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.report_event_device('aa000000-0000-4000-8000-000000000021', 'test-device', 'puerta', 'Puerta 1', 0, true);
do $$ begin
  if not exists (select 1 from public.my_purchase_events() where id = 'aa000000-0000-4000-8000-000000000021') then
    raise exception 'No se encuentra la compra de la fiesta finalizada';
  end if;
  if not exists (select 1 from public.owner_event_devices('aa000000-0000-4000-8000-000000000021') where confirmed_at is not null) then
    raise exception 'No llegó la confirmación';
  end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
do $$ begin
  if exists (select 1 from public.my_purchase_events() where id = 'aa000000-0000-4000-8000-000000000021') then
    raise exception 'La cuenta vio una fiesta ajena';
  end if;
end $$;
rollback;
