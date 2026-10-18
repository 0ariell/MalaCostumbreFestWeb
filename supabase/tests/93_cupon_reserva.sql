-- Cupón de un solo uso: la segunda compra pendiente no puede tomarlo y un pago nunca falla por el cupón.
begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_a uuid; v_buyer jsonb; v_rejected boolean := false;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  update events set status='en_venta', capacity=greatest(capacity,100000), settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id=v_event;
  v_buyer := jsonb_build_object('name','Prueba cupon','dni','12345678','email','cupon@example.test');
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test cupon '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',10000,0,10,1);
  insert into coupons(event_id,code,kind,value,max_uses,active) values(v_event,'UNICO1','monto',1000,1,true);

  v_a := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), v_buyer, null, 'UNICO1');
  begin
    perform create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), v_buyer, null, 'UNICO1');
  exception when others then v_rejected := true; end;
  if not v_rejected then raise exception 'FALLÓ: dos compras pendientes tomaron el cupón de un solo uso'; end if;

  -- Aunque el contador ya esté al tope (carrera vieja), confirmar el pago no puede fallar.
  update coupons set uses = max_uses where event_id = v_event and code = 'UNICO1';
  perform confirm_payment(v_a, 'TEST-CUPON-'||v_a, true);
  if not exists (select 1 from orders where id = v_a and status = 'pagada') then raise exception 'FALLÓ: el pago con cupón al tope no quedó pagado'; end if;
  if not exists (select 1 from tickets where order_id = v_a) then raise exception 'FALLÓ: no se emitió la entrada'; end if;
end $$;
rollback;
\echo 'OK: cupón reservado y pago seguro'
