-- Las señas vencidas no figuran como pagos para devolver; un pago sobre una compra vencida común sí.
begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_o1 uuid; v_o2 uuid; n int;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  update events set status='en_venta', capacity=greatest(capacity,100000), settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id=v_event;
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test sena '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',10000,0,10,1);
  v_o1 := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), jsonb_build_object('name','Sena vencida','dni','12345671','email','sena@example.test'), null, null);
  v_o2 := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), jsonb_build_object('name','Pago tardio','dni','12345672','email','tardio@example.test'), null, null);
  update orders set status='expirada', mp_payment_id='SENA1', contract_total=20000 where id=v_o1;
  insert into payment_attempts(provider_payment_id, order_id, event_id, status, amount, approved_at) values ('SENA1', v_o1, v_event, 'approved', 10000, now());
  perform private.audit(v_event, 'seña.vencida', 'orders', v_o1::text, '{"seña_no_reintegrada":true}'::jsonb);
  update orders set status='expirada', mp_payment_id=null where id=v_o2;
  insert into payment_attempts(provider_payment_id, order_id, event_id, status, amount, approved_at) values ('LATE2', v_o2, v_event, 'approved', 10000, now());

  select count(*) into n from refunds_pending(v_event) where order_id = v_o1;
  if n <> 0 then raise exception 'FALLÓ: una seña vencida figura como pago para devolver'; end if;
  select count(*) into n from refunds_pending(v_event) where order_id = v_o2;
  if n <> 1 then raise exception 'FALLÓ: un pago tardío real dejó de figurar para devolver'; end if;
  if owner_operations(v_event)::text like '%pago:SENA1%' then raise exception 'FALLÓ: la seña vencida figura en Operación'; end if;
  if owner_operations(v_event)::text not like '%pago:LATE2%' then raise exception 'FALLÓ: el pago tardío real no figura en Operación'; end if;
end $$;
rollback;
\echo 'OK: señas vencidas no figuran para devolver'
