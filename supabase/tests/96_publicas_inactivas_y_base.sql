-- Una pública desactivada con ventas sigue en el tablero; "faltan" usa la base elegida.
begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_order uuid; v_buyer jsonb; v_board jsonb; v_row jsonb;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  insert into event_roles(user_id,event_id,role) values(v_owner,v_event,'rrpp') on conflict(user_id,event_id,role) do update set active=true;
  insert into promoters(user_id,event_id,code,slug,can_sell) values(v_owner,v_event,'TESTB'||replace(v_owner::text,'-',''),'testb'||replace(v_owner::text,'-',''),true)
    on conflict(user_id,event_id) do update set can_sell=true;
  update events set status='en_venta', capacity=greatest(capacity,100000), settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000},"goal_basis":"ingresadas"}'::jsonb where id=v_event;
  v_buyer := jsonb_build_object('name','Prueba base','dni','12345678','email','base@example.test');
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test base '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',10000,0,10,1);
  insert into promoter_goals(event_id,min_count,reward,promoter_id) values(v_event,1,1000,v_owner),(v_event,2,5000,v_owner);
  v_order := create_order_for(v_owner, v_event, jsonb_build_array(jsonb_build_object('ticket_type_id',v_type,'quantity',1)), v_buyer, (select slug from promoters where event_id=v_event and user_id=v_owner), null);
  perform confirm_payment(v_order, 'TEST-BASE-'||v_order, true);
  -- Con base "ingresadas" nadie entró todavía: el próximo objetivo sigue siendo el de 1 (con la base vieja daba 2).
  v_board := promoter_board(v_event);
  select x into v_row from jsonb_array_elements(v_board->'rows') x where x->>'promoter_id' = v_owner::text;
  if (v_row->>'entries')::int <> 1 or (v_row->>'next_goal')::int <> 1 then raise exception 'FALLÓ: el objetivo siguiente no se calculó'; end if;
  update event_roles set active=false where user_id=v_owner and event_id=v_event and role='rrpp';
  v_board := promoter_board(v_event);
  if not exists (select 1 from jsonb_array_elements(v_board->'rows') x where x->>'promoter_id' = v_owner::text and (x->>'entries')::int = 1) then
    raise exception 'FALLÓ: la pública desactivada con ventas desapareció del tablero';
  end if;
end $$;
rollback;
\echo 'OK: públicas inactivas siguen en el tablero'
