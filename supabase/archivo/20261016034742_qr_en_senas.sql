-- La seña entrega el QR inmediatamente. El consumo queda bloqueado hasta pagar el saldo.
alter table public.orders add column balance_due_at timestamptz;

create function private.deposit_due_at(p_event uuid) returns timestamptz
language plpgsql stable security definer set search_path=public as $$
declare v_start timestamp; v_time time; v_date date;
begin
  select e.starts_at at time zone 'America/Argentina/Buenos_Aires',
         coalesce(nullif(e.settings->>'deposit_due_time','')::time,time '04:00')
    into v_start,v_time from events e where e.id=p_event;
  if v_start is null then raise exception 'Evento inexistente.'; end if;
  v_date:=v_start::date;
  if v_start::time>=v_time then v_date:=v_date+1; end if;
  return (v_date+v_time) at time zone 'America/Argentina/Buenos_Aires';
end $$;
revoke all on function private.deposit_due_at(uuid) from public,anon,authenticated;

-- La cotización crea una fecha real de vencimiento, calculada con la hora argentina del evento.
do $$ declare v_def text;
begin
  select pg_get_functiondef('public.create_sales_link_order_for(uuid,uuid,jsonb)'::regprocedure) into v_def;
  if strpos(v_def,'update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now where id=v_id;')=0 then
    raise exception 'Cambió create_sales_link_order_for: revisar vencimiento de señas.';
  end if;
  execute replace(v_def,
    'update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now where id=v_id;',
    'update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now, balance_due_at=case when v_full>v_l.pay_now then private.deposit_due_at(v_l.event_id) end where id=v_id;');
end $$;

create or replace function private.issue_settled_order(p_order uuid) returns void
language plpgsql security definer set search_path=public,extensions as $$
declare v_o orders; v_i order_items; v_t ticket_types; v_b batches; v_ticket tickets;
  v_w uuid; v_shared uuid; v_leader uuid; v_id uuid; v_credit int; v_people int;
  n int; m int; v_first text; v_tid uuid; v_settled boolean;
begin
  select * into v_o from orders where id=p_order for update;
  if not found or v_o.status<>'pagada' then return; end if;
  v_settled:=coalesce(v_o.contract_total,v_o.total)<=v_o.total+v_o.balance_paid;

  if not exists(select 1 from tickets where order_id=p_order) then
    v_first:=split_part(v_o.buyer_name,' ',1);
    for v_tid in select distinct ticket_type_id from order_items where order_id=p_order loop
      select * into v_t from ticket_types where id=v_tid;
      v_shared:=null; v_leader:=null; n:=0;
      select coalesce(sum(i.quantity*coalesce(b.bar_credit,v_t.bar_credit)),0),sum(i.quantity*v_t.people_per_unit)
        into v_credit,v_people from order_items i join batches b on b.id=i.batch_id
        where i.order_id=p_order and i.ticket_type_id=v_tid;
      if v_settled and v_credit>0 and (v_t.group_pass or v_t.kind='mesa') then
        insert into wallets(event_id,label,initial,balance)
          values(v_o.event_id,case when v_t.kind='mesa' then v_t.name||' · '||v_o.buyer_name else v_o.buyer_name end,v_credit,v_credit)
          returning id into v_shared;
      end if;
      for v_i in select * from order_items where order_id=p_order and ticket_type_id=v_tid order by batch_id loop
        select * into v_b from batches where id=v_i.batch_id;
        for m in 1..v_i.quantity*v_t.people_per_unit loop
          n:=n+1; v_id:=gen_random_uuid();
          if v_t.group_pass then if n=1 then v_leader:=v_id; end if; else v_leader:=v_id; end if;
          v_w:=v_shared;
          if v_settled and v_w is null and coalesce(v_b.bar_credit,v_t.bar_credit)>0 then
            insert into wallets(event_id,label,initial,balance)
              values(v_o.event_id,v_o.buyer_name,coalesce(v_b.bar_credit,v_t.bar_credit),coalesce(v_b.bar_credit,v_t.bar_credit)) returning id into v_w;
          end if;
          insert into tickets(id,order_id,event_id,ticket_type_id,batch_id,owner_id,holder_name,holder_dni,holder_email,wallet_id,seat_role,promoter_id,pass_id)
          values(v_id,p_order,v_o.event_id,v_t.id,v_i.batch_id,v_o.buyer_id,
            case when n>1 and (v_t.group_pass or v_t.kind='mesa') then 'Acompañante '||(n-1)||' de '||v_first else v_o.buyer_name end,
            case when n>1 and (v_t.group_pass or v_t.kind='mesa') then '—' else v_o.buyer_dni end,
            v_o.buyer_email,v_w,case when v_t.kind='mesa' or (v_t.group_pass and v_people>1) then case when n=1 then 'titular' else 'invitado' end end,
            v_o.promoter_id,v_leader);
        end loop;
      end loop;
    end loop;
    return;
  end if;

  -- Al completar el saldo no se recrean QR: solamente se habilita su consumo.
  if not v_settled then return; end if;
  for v_tid in select distinct ticket_type_id from tickets where order_id=p_order and wallet_id is null loop
    select * into v_t from ticket_types where id=v_tid;
    if v_t.group_pass or v_t.kind='mesa' then
      select coalesce(sum(i.quantity*coalesce(b.bar_credit,v_t.bar_credit)),0)
        into v_credit from order_items i join batches b on b.id=i.batch_id
        where i.order_id=p_order and i.ticket_type_id=v_tid;
      if v_credit>0 then
        insert into wallets(event_id,label,initial,balance)
          values(v_o.event_id,case when v_t.kind='mesa' then v_t.name||' · '||v_o.buyer_name else v_o.buyer_name end,v_credit,v_credit)
          returning id into v_w;
        update tickets set wallet_id=v_w where order_id=p_order and ticket_type_id=v_tid and wallet_id is null;
      end if;
    else
      for v_ticket in select * from tickets where order_id=p_order and ticket_type_id=v_tid and wallet_id is null loop
        select * into v_b from batches where id=v_ticket.batch_id;
        v_credit:=coalesce(v_b.bar_credit,v_t.bar_credit);
        if v_credit>0 then
          insert into wallets(event_id,label,initial,balance) values(v_o.event_id,v_o.buyer_name,v_credit,v_credit) returning id into v_w;
          update tickets set wallet_id=v_w where id=v_ticket.id;
        end if;
      end loop;
    end if;
  end loop;
end $$;
revoke all on function private.issue_settled_order(uuid) from public,anon,authenticated;

-- El cron existente también cancela las señas impagas al vencer: anula el QR y libera el cupo.
create or replace function public.expire_reservations() returns integer
language plpgsql security definer set search_path=public,extensions as $$
declare v_o record; v_i order_items; n int:=0;
begin
  for v_o in select id from orders where status='pendiente' and reserved_until<now()
    and not(pay_method='transferencia' and transfer_reported_at is not null) for update skip locked loop
    perform confirm_payment(v_o.id,null,false); n:=n+1;
  end loop;
  for v_o in select id,event_id from orders where status='pagada' and contract_total>total+balance_paid
    and balance_due_at<now() and not exists(select 1 from tickets where order_id=orders.id and status='usada')
    for update skip locked loop
    for v_i in select * from order_items where order_id=v_o.id loop
      update batches set sold=greatest(0,sold-v_i.quantity) where id=v_i.batch_id;
    end loop;
    update tickets set status='anulada' where order_id=v_o.id and status='valida';
    update orders set status='expirada' where id=v_o.id;
    perform private.audit(v_o.event_id,'seña.vencida','orders',v_o.id::text,jsonb_build_object('seña_no_reintegrada',true));
    n:=n+1;
  end loop;
  update events set status='en_venta',settings=settings-'sale_opens_at'
    where status::text in ('borrador','pausada') and (settings->>'sale_opens_at')::timestamptz<=now();
  return n;
end $$;

-- La compra señada puede mostrar sus QR; el correo final se mantiene para cuando se completa el saldo.
-- Las reservas vencidas también notifican aunque la seña inicial haya sido por Mercado Pago.
create or replace function private.trg_mail_order() returns trigger
language plpgsql security definer set search_path=public,extensions as $$
declare v_changed boolean:=tg_op='INSERT' or old.status is distinct from new.status;
begin
  if new.status='pagada' and v_changed and coalesce(new.contract_total,new.total)<=new.total+new.balance_paid then
    perform private.mail_enqueue(new.event_id,'compra',new.buyer_email,new.id,null,'compra:'||new.id);
  elsif new.status='pendiente' and new.pay_method='transferencia' and (tg_op='INSERT' or old.pay_method is distinct from new.pay_method) then
    perform private.mail_enqueue(new.event_id,'transferencia',new.buyer_email,new.id,null,'transferencia:'||new.id);
  elsif new.status='expirada' and v_changed and (new.pay_method='transferencia' or new.contract_total is not null) then
    perform private.mail_enqueue(new.event_id,'vencida',new.buyer_email,new.id,null,'vencida:'||new.id);
  elsif new.status='reembolsada' and v_changed then
    perform private.mail_enqueue(new.event_id,'devolucion',new.buyer_email,new.id,null,'devolucion:'||new.id);
  end if;
  return null;
end $$;

-- No hay compras señadas en producción hoy, pero esto mantiene una migración segura si las hubiera.
select private.issue_settled_order(id) from orders where status='pagada' and contract_total>total+balance_paid;
