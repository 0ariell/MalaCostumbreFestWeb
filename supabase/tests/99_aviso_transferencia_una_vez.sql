-- Avisar la transferencia varias veces no estira la reserva.
begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_batch uuid; v_order uuid; v_first timestamptz;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  update events set status='en_venta', capacity=greatest(capacity,100000), settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id=v_event;
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test aviso '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',10000,0,10,1) returning id into v_batch;
  v_order := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)),
    jsonb_build_object('name','Prueba aviso','dni','12345678','email','aviso@example.test'), null, null);
  update orders set pay_method='transferencia' where id=v_order;
  perform report_transfer(v_order);
  select transfer_reported_at into v_first from orders where id=v_order;
  if v_first is null then raise exception 'FALLÓ: el primer aviso no quedó guardado'; end if;
  update orders set transfer_reported_at = now() - interval '40 hours' where id=v_order;
  v_first := now() - interval '40 hours';
  perform report_transfer(v_order);
  if (select transfer_reported_at from orders where id=v_order) is distinct from v_first then
    raise exception 'FALLÓ: un segundo aviso reinició las 48 h';
  end if;
end $$;
rollback;
\echo 'OK: el aviso de transferencia se cuenta una sola vez'
