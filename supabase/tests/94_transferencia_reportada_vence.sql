-- Una transferencia avisada vence a las 48 h; antes de eso sigue reservada.
begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_batch uuid; v_buyer jsonb; v_new uuid; v_old uuid;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  update events set status='en_venta', capacity=greatest(capacity,100000), settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id=v_event;
  v_buyer := jsonb_build_object('name','Prueba transf','dni','12345678','email','transf@example.test');
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test transf '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',10000,0,10,1) returning id into v_batch;
  v_new := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), v_buyer, null, null);
  v_old := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), v_buyer, null, null);
  update orders set pay_method='transferencia', reserved_until=now()-interval '1 minute', transfer_reported_at=now()-interval '1 hour' where id=v_new;
  update orders set pay_method='transferencia', reserved_until=now()-interval '1 minute', transfer_reported_at=now()-interval '49 hours' where id=v_old;
  perform expire_reservations();
  if (select status from orders where id=v_new) <> 'pendiente' then raise exception 'FALLÓ: venció una transferencia avisada hace 1 hora'; end if;
  if (select status from orders where id=v_old) <> 'expirada' then raise exception 'FALLÓ: una transferencia avisada hace 49 h siguió reteniendo el lugar'; end if;
  if (select reserved from batches where id=v_batch) <> 1 then raise exception 'FALLÓ: no se liberó exactamente el cupo vencido'; end if;
end $$;
rollback;
\echo 'OK: transferencia avisada vence a las 48 h'
