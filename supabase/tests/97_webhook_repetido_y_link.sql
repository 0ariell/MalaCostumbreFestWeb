begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_mesa uuid; v_batch uuid; v_o uuid; v_buyer jsonb; v_r text; v_quote uuid; v_ord uuid;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  insert into event_roles(user_id,event_id,role) values(v_owner,v_event,'rrpp') on conflict(user_id,event_id,role) do update set active=true;
  insert into promoters(user_id,event_id,code,slug,can_sell) values(v_owner,v_event,'TESTC'||replace(v_owner::text,'-',''),'testc'||replace(v_owner::text,'-',''),true)
    on conflict(user_id,event_id) do update set can_sell=true;
  update events set status='en_venta', capacity=greatest(capacity,100000), settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id=v_event;
  v_buyer := jsonb_build_object('name','Prueba webhook','dni','12345678','email','wh@example.test');
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test wh '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',10000,0,10,1);

  -- 1) Pago aprobado, la compra queda vencida/anulada y el mismo aviso llega de nuevo: no se revive.
  v_o := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), v_buyer, null, null);
  v_r := confirm_mp_payment(v_o, 'WH-1-'||v_o, 'approved', 10000, 'ARS');
  if v_r <> 'aprobado' then raise exception 'FALLÓ: no se aprobó el pago (%)', v_r; end if;
  update orders set status = 'expirada' where id = v_o;
  v_r := confirm_mp_payment(v_o, 'WH-1-'||v_o, 'approved', 10000, 'ARS');
  if v_r <> 'repetido' then raise exception 'FALLÓ: el aviso repetido devolvió % en vez de repetido', v_r; end if;
  if (select status from orders where id = v_o) <> 'expirada' then raise exception 'FALLÓ: el aviso repetido revivió la compra'; end if;

  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,vip,active,sellable,group_pass,commission_pct)
    values(v_event,'Mesa wh '||gen_random_uuid(),'mesa','',2,10000,1,'vip',true,false,true,true,10) returning id into v_mesa;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_mesa,'Test',500000,0,4,1) returning id into v_batch;
  -- 2) Compra por link de pública que vence sin pago: el link queda libre.
  update ticket_types set allow_deposit = true where id = v_mesa;
  v_quote := create_sales_link(v_event, v_owner, jsonb_build_array(jsonb_build_object('ticketTypeId',v_mesa,'quantity',1,'deposit',200000)));
  v_ord := create_sales_link_order_for(v_owner, v_quote, v_buyer);
  perform confirm_payment(v_ord, null, false);
  if (select order_id from sales_links where token = v_quote) is not null then raise exception 'FALLÓ: el link quedó quemado'; end if;
end $$;
rollback;
\echo 'OK: aviso repetido de MP y link liberado'
