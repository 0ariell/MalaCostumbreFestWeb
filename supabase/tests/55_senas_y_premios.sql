-- Prueba transaccional: todos los fixtures, correos y reservas se revierten.
begin;
do $$
declare v_owner uuid; v_event uuid; v_type uuid; v_general uuid; v_batch uuid; v_quote uuid; v_order uuid; v_expired uuid; v_ticket uuid; v_goal uuid; v_award uuid; v_repeat uuid; v_board jsonb; v_buyer jsonb; v_mail uuid; v_lease uuid; v_prep jsonb; v_rejected boolean;
begin
  select r.user_id,r.event_id into v_owner,v_event from event_roles r where r.role='owner' and r.active limit 1;
  if v_owner is null then raise exception 'El fixture necesita un Owner.'; end if;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  insert into event_roles(user_id,event_id,role) values(v_owner,v_event,'rrpp') on conflict(user_id,event_id,role) do update set active=true;
  insert into promoters(user_id,event_id,code,slug,can_sell)
    values(v_owner,v_event,'TEST'||replace(v_owner::text,'-',''),'test'||replace(v_owner::text,'-',''),true)
    on conflict(user_id,event_id) do update set can_sell=true;
  update events set status='en_venta',capacity=greatest(capacity,100000),settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id=v_event;
  v_buyer:=jsonb_build_object('name','Prueba de reserva','dni','12345678','email','prueba@example.test');
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,vip,active,sellable,group_pass,commission_pct)
    values(v_event,'Test seña '||gen_random_uuid(),'mesa','',2,10000,1,'vip',true,false,true,true,10) returning id into v_type;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_type,'Test',500000,0,4,1) returning id into v_batch;
  -- Por defecto la mesa se paga completa: la base no deja armar un link con seña.
  v_rejected:=false;
  begin perform create_sales_link(v_event,v_owner,jsonb_build_array(jsonb_build_object('ticketTypeId',v_type,'quantity',1,'deposit',200000)));
  exception when others then v_rejected:=sqlerrm like '%se paga completo%'; end;
  if not v_rejected then raise exception 'Una mesa que se paga completa aceptó seña.'; end if;
  if create_sales_link(v_event,v_owner,jsonb_build_array(jsonb_build_object('ticketTypeId',v_type,'quantity',1))) is null then raise exception 'No se pudo armar el link completo.'; end if;
  update ticket_types set allow_deposit=true where id=v_type;
  -- Un link con seña armado antes de pasar la mesa a pago completo ya no se puede usar.
  v_quote:=create_sales_link(v_event,v_owner,jsonb_build_array(jsonb_build_object('ticketTypeId',v_type,'quantity',1,'deposit',200000)));
  update ticket_types set allow_deposit=false where id=v_type;
  v_rejected:=false;
  begin perform create_sales_link_order_for(v_owner,v_quote,v_buyer);
  exception when others then v_rejected:=sqlerrm like '%se paga completa%'; end;
  if not v_rejected then raise exception 'Se usó un link con seña de una mesa que ahora se paga completa.'; end if;
  update ticket_types set allow_deposit=true where id=v_type;
  v_rejected:=false;
  begin perform create_sales_link(v_event,v_owner,jsonb_build_array(jsonb_build_object('ticketTypeId',v_type,'quantity',1,'deposit',500001)));
  exception when others then v_rejected:=true; end;
  if not v_rejected then raise exception 'Se aceptó una seña mayor que el precio.'; end if;
  v_quote:=create_sales_link(v_event,v_owner,jsonb_build_array(jsonb_build_object('ticketTypeId',v_type,'quantity',1,'deposit',200000)));
  if (sales_link_preview(v_quote)->>'balance')::int<>300000 then raise exception 'Saldo de cotización incorrecto.'; end if;
  v_order:=create_sales_link_order_for(v_owner,v_quote,v_buyer);
  if not exists(select 1 from orders where id=v_order and total=200000 and contract_total=500000 and extract(hour from balance_due_at at time zone 'America/Argentina/Buenos_Aires')=4 and extract(minute from balance_due_at at time zone 'America/Argentina/Buenos_Aires')=0) then raise exception 'Importes o vencimiento de orden incorrectos.'; end if;
  v_rejected:=false;
  begin perform create_sales_link_order_for(v_owner,v_quote,v_buyer); exception when others then v_rejected:=true; end;
  if not v_rejected then raise exception 'Se reutilizó un link ya consumido.'; end if;
  if confirm_mp_payment(v_order,'TEST-SENA-'||v_order,'approved',200000,'ARS')<>'aprobado' then raise exception 'No se confirmó la seña.'; end if;
  if (select count(*) from tickets where order_id=v_order)<>2 then raise exception 'La seña no emitió el QR del grupo.'; end if;
  if exists(select 1 from tickets where order_id=v_order and wallet_id is not null) then raise exception 'La seña habilitó consumo antes de cobrar el saldo.'; end if;
  if not exists(select 1 from mail_outbox where dedupe='sena:'||v_order and kind='compra') then raise exception 'La seña no mandó su mail.'; end if;
  update mail_outbox set status='enviando', lease=gen_random_uuid(), next_try_at=now()+interval '5 minutes' where dedupe='sena:'||v_order returning id, lease into v_mail, v_lease;
  v_prep:=mail_prepare(v_mail, v_lease);
  if (v_prep->'order'->>'stage')<>'sena' or (v_prep->'order'->>'paid')::int<>200000 or (v_prep->'order'->>'balance')::int<>300000 or (v_prep->'passes'->0->>'kind')<>'mesa' then raise exception 'El mail de la seña no trae importes: %', v_prep; end if;
  select id into v_ticket from tickets where order_id=v_order and id=pass_id;
  v_board:=pass_admit(v_ticket,1,'PRUEBA','PRUEBA');
  if not (v_board->>'ok')::boolean or (v_board->>'balance_due')::int<>300000 then raise exception 'Puerta no informó el saldo pendiente de la mesa.'; end if;
  if not exists(select 1 from batches where id=v_batch and sold=1 and reserved=0) then raise exception 'La seña no ocupó el cupo.'; end if;
  v_rejected:=false;
  begin perform settle_order_balance(v_order,1,'transferencia','TEST'); exception when others then v_rejected:=true; end;
  if not v_rejected then raise exception 'Se aceptó un saldo incorrecto.'; end if;
  perform settle_order_balance(v_order,300000,'transferencia','PRUEBA TRANSACCIONAL');
  perform settle_order_balance(v_order,300000,'transferencia','PRUEBA REPETIDA');
  if (select count(*) from tickets where order_id=v_order)<>2 then raise exception 'Emisión incorrecta o duplicada al completar el saldo.'; end if;
  if (select sum(w.balance) from wallets w where w.id in(select wallet_id from tickets where order_id=v_order))<>10000 then raise exception 'Consumo de mesa incorrecto.'; end if;
  if not private.order_has_consumed_value(v_order) then raise exception 'No se protege el segundo cobro de una devolución MP incompleta.'; end if;

  -- Una seña vencida sin ingresos anula su QR y libera exactamente su cupo.
  v_quote:=create_sales_link(v_event,v_owner,jsonb_build_array(jsonb_build_object('ticketTypeId',v_type,'quantity',1,'deposit',200000)));
  v_expired:=create_sales_link_order_for(v_owner,v_quote,v_buyer);
  perform confirm_mp_payment(v_expired,'TEST-SENA-VENCE-'||v_expired,'approved',200000,'ARS');
  update orders set balance_due_at=now()-interval '1 minute' where id=v_expired;
  perform expire_reservations();
  if not exists(select 1 from orders where id=v_expired and status='expirada') then raise exception 'La seña vencida siguió activa.'; end if;
  if exists(select 1 from tickets where order_id=v_expired and status<>'anulada') then raise exception 'El QR vencido siguió válido.'; end if;
  if not exists(select 1 from batches where id=v_batch and sold=1) then raise exception 'El vencimiento no liberó el cupo correcto.'; end if;

  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'Test objetivo '||gen_random_uuid(),'general','',1,0,1,'comun',true,true) returning id into v_general;
  insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values(v_general,'Test',10000,0,2,1);
  v_order:=create_order_for(v_owner,v_event,jsonb_build_array(jsonb_build_object('ticket_type_id',v_general,'quantity',1)),v_buyer,(select slug from promoters where event_id=v_event and user_id=v_owner),null);
  perform confirm_mp_payment(v_order,'TEST-GOAL-'||v_order,'approved',10000,'ARS');
  update events set settings=jsonb_set(settings,'{goal_basis}','"pagadas"') where id=v_event;
  insert into promoter_goals(event_id,min_count,reward,promoter_id,reward_ticket_type_id,reward_quantity)
    values(v_event,1,0,v_owner,v_type,1) returning id into v_goal;
  v_award:=claim_goal_reward(v_goal);
  v_repeat:=claim_goal_reward(v_goal);
  if v_award is distinct from v_repeat then raise exception 'Se duplicó un premio de objetivo.'; end if;
  if (select count(*) from tickets where order_id=v_award)<>2 then raise exception 'No se emitió la mesa oculta de premio.'; end if;
  if (select active from ticket_types where id=v_type) then raise exception 'El premio hizo visible una mesa oculta.'; end if;
  if has_function_privilege('authenticated','public.create_sales_link_order_for(uuid,uuid,jsonb,jsonb)','execute') then raise exception 'El cliente puede crear órdenes privilegiadas directamente.'; end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  v_rejected:=false;
  begin perform create_sales_link(v_event,v_owner,jsonb_build_array(jsonb_build_object('ticketTypeId',v_type,'quantity',1,'deposit',200000)));
  exception when insufficient_privilege then v_rejected:=true; end;
  if not v_rejected then raise exception 'Un usuario ajeno pudo crear un link.'; end if;
end $$;
rollback;
