-- Cancelar la compra pendiente libera el lugar y el cupón; solo la puede cancelar su comprador.
begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_batch uuid; v_order uuid; v_other uuid := gen_random_uuid(); v_ok boolean;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  update events set status='en_venta', capacity=greatest(capacity,100000), settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id=v_event;
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test cancelar '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',10000,0,3,1) returning id into v_batch;
  v_order := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',2)),
    jsonb_build_object('name','Prueba cancelar','dni','12345678','email','cancelar@example.test'), null, null);
  if (select reserved from batches where id=v_batch) <> 2 then raise exception 'FALLÓ: la compra no reservó 2'; end if;

  -- otra persona no puede cancelarla
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin perform cancel_pending_order(v_order); v_ok := true; exception when others then v_ok := false; end;
  if v_ok then raise exception 'FALLÓ: otra persona canceló una compra ajena'; end if;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform cancel_pending_order(v_order);
  if (select status from orders where id=v_order) <> 'expirada' then raise exception 'FALLÓ: la compra no quedó cancelada'; end if;
  if (select reserved from batches where id=v_batch) <> 0 then raise exception 'FALLÓ: no se liberó el lugar'; end if;

  begin perform cancel_pending_order(v_order); v_ok := true; exception when others then v_ok := false; end;
  if v_ok then raise exception 'FALLÓ: se canceló dos veces'; end if;
end $$;
rollback;
\echo 'OK: cancelar compra pendiente'
