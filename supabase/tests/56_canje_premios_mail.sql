-- Regresión autocontenida: canje de entrada + saldo tras unificar mail_enqueue.
-- Ejecutable en laboratorio o con execute_sql. Sin envíos ni datos persistentes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
-- Evita despertar al worker incluso si el proyecto tiene correo configurado.
update private.mail_state set function_url = null where id = 1;

do $$
declare
  v_user uuid := gen_random_uuid(); v_other uuid := gen_random_uuid();
  v_event uuid; v_type uuid; v_batch uuid; v_benefit uuid;
  v_entry uuid; v_credit uuid; v_order uuid; v_ticket uuid; v_wallet uuid;
  v_entry_token text; v_credit_token text;
  v_result jsonb; v_rejected boolean; v_ref uuid := gen_random_uuid();
begin
  insert into auth.users(id,email) values
    (v_user, v_user::text || '@example.test'), (v_other, v_other::text || '@example.test');
  insert into profiles(id,name,email,dni) values
    (v_user,'Prueba premio',v_user::text || '@example.test','30100100'),
    (v_other,'Otra cuenta',v_other::text || '@example.test','30100101')
    on conflict(id) do update set dni=excluded.dni;
  insert into events(name,starts_at,venue,capacity,status)
    values('Regresión premios',now()+interval '30 days','Prueba',10,'en_venta') returning id into v_event;
  insert into ticket_types(event_id,name,kind,people_per_unit,bar_credit)
    values(v_event,'Entrada prueba','general',1,0) returning id into v_type;
  insert into batches(ticket_type_id,name,sort_order,price,quota)
    values(v_type,'Prueba',1,1000,10) returning id into v_batch;
  insert into benefits(event_id,title,kind,ticket_type_id)
    values(v_event,'Prueba entrada','entrada',v_type) returning id into v_benefit;
  insert into benefit_links(event_id,benefit_id) values(v_event,v_benefit) returning id,token into v_entry,v_entry_token;
  insert into benefits(event_id,title,kind,amount)
    values(v_event,'Prueba saldo','saldo',100000) returning id into v_benefit;
  insert into benefit_links(event_id,benefit_id) values(v_event,v_benefit) returning id,token into v_credit,v_credit_token;

  -- La llamada de seis argumentos contiene el mismo NULL/literal del trigger.
  if not private.mail_enqueue(v_event,'prueba',v_user::text || '@example.test',null::uuid,null,'six:'||v_entry) then
    raise exception 'No se encoló la llamada de seis argumentos.';
  end if;
  if private.mail_enqueue(v_event,'prueba',v_user::text || '@example.test',null::uuid,null,'six:'||v_entry) then
    raise exception 'La cola duplicó el correo.';
  end if;
  if not private.mail_enqueue(v_event,'prueba',v_user::text || '@example.test',null,null,'seven:'||v_entry,v_ref) then
    raise exception 'No se encoló la llamada de siete argumentos.';
  end if;
  if not exists(select 1 from mail_outbox where dedupe='seven:'||v_entry and ref_id=v_ref) then
    raise exception 'La firma de siete argumentos perdió ref_id.';
  end if;

  perform set_config('request.jwt.claim.sub',v_user::text,true);
  set local role authenticated;
  perform claim_benefit(v_entry_token);
  perform claim_benefit(v_credit_token);
  v_rejected:=false;
  begin perform redeem_benefit(v_credit);
  exception when sqlstate '22023' then
    if sqlerrm not like 'Primero necesitás una entrada:%' then raise; end if;
    v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Saldo canjeado sin entrada.'; end if;
  v_result:=redeem_benefit(v_entry);
  v_order:=(v_result->>'order_id')::uuid;
  if not coalesce((redeem_benefit(v_entry)->>'repetido')::boolean,false) then
    raise exception 'Canje repetido no es idempotente.';
  end if;
  reset role;

  if (select count(*) from tickets where order_id=v_order and owner_id=v_user and status='valida')<>1 then
    raise exception 'No se emitió exactamente una entrada válida.';
  end if;
  select id into v_ticket from tickets where order_id=v_order;
  if not coalesce((private.qr_verify(private.qr_static(v_ticket))->>'ok')::boolean,false) then
    raise exception 'QR de premio inválido.';
  end if;
  if (select count(*) from mail_outbox where order_id=v_order and kind='compra')<>1 then
    raise exception 'Falta correo de emisión o está duplicado.';
  end if;
  if not exists(select 1 from batches where id=v_batch and sold=1 and reserved=0) then
    raise exception 'Cupo de premio incorrecto.';
  end if;
  set local role authenticated;
  perform redeem_benefit(v_credit);
  perform redeem_benefit(v_credit);
  reset role;
  select wallet_id into v_wallet from tickets where id=v_ticket;
  if not exists(select 1 from wallets where id=v_wallet and balance=100000 and initial=100000)
     or (select count(*) from wallet_txns where wallet_id=v_wallet and amount=100000)<>1 then
    raise exception 'Saldo no acreditado exactamente una vez.';
  end if;

  perform set_config('request.jwt.claim.sub',v_other::text,true);
  set local role authenticated;
  v_rejected:=false;
  begin perform redeem_benefit(v_entry);
  exception when insufficient_privilege then v_rejected:=true; end;
  if not v_rejected then raise exception 'Otra cuenta pudo canjear el premio.'; end if;
  reset role;
  if has_function_privilege('anon','public.redeem_benefit(uuid)','EXECUTE')
     or has_function_privilege('authenticated','private.mail_enqueue(uuid,text,text,uuid,uuid,text,uuid)','EXECUTE') then
    raise exception 'Se expusieron funciones internas.';
  end if;
end $$;
-- Ejecutar también los triggers de correo diferidos antes de revertir todo.
set constraints all immediate;
select 'OK: entrada, QR, correo, saldo, idempotencia y permisos' as resultado;
rollback;
