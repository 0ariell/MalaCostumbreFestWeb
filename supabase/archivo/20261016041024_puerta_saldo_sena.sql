-- Puerta informa el saldo pendiente de una mesa señada, incluso sin conexión.
create or replace function public.check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean default false, p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare v_t tickets; v_bal int; v_deadline timestamptz; v_vip boolean; v_due int;
begin
  select * into v_t from tickets where id=p_ticket for update;
  if not found then return jsonb_build_object('ok',false,'reason','no_existe'); end if;
  if not private.has_role(v_t.event_id,'puerta') and not private.is_owner(v_t.event_id) then raise exception 'Sin permiso'; end if;
  if v_t.status='anulada' then return jsonb_build_object('ok',false,'reason','anulada'); end if;
  if v_t.status='usada' then return jsonb_build_object('ok',false,'reason','usada','used_at',v_t.used_at,'name',v_t.holder_name); end if;
  if exists(select 1 from blacklist where event_id=v_t.event_id and dni=v_t.holder_dni) then
    return jsonb_build_object('ok',false,'reason','blacklist','name',v_t.holder_name);
  end if;
  select private.night_deadline(e.starts_at,b.entry_until),tt.vip into v_deadline,v_vip
    from batches b join events e on e.id=v_t.event_id join ticket_types tt on tt.id=v_t.ticket_type_id where b.id=v_t.batch_id;
  if v_deadline is not null and p_at>v_deadline then
    return jsonb_build_object('ok',false,'reason','horario','name',v_t.holder_name,'deadline',v_deadline);
  end if;
  update tickets set status='usada',used_at=p_at where id=p_ticket;
  insert into checkins(event_id,ticket_id,direction,gate,device_id,scanned_by,at,offline)
    values(v_t.event_id,p_ticket,'in',p_gate,p_device,auth.uid(),p_at,p_offline);
  select balance into v_bal from wallets where id=v_t.wallet_id;
  select greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid) into v_due from orders o where o.id=v_t.order_id;
  return jsonb_build_object('ok',true,'name',v_t.holder_name,'dni',v_t.holder_dni,'wallet_balance',v_bal,
    'vip',coalesce(v_vip,false),'balance_due',coalesce(v_due,0));
end $$;

create or replace function public.pass_check(p_token text,p_gate text,p_device text,p_count int default null) returns jsonb
language plpgsql security definer set search_path=public,extensions as $$
declare v jsonb; v_t tickets; v_size int; v_due int;
begin
  v:=private.qr_verify(p_token);
  if not (v->>'ok')::boolean then return v; end if;
  if not private.has_role((v->>'event')::uuid,'puerta') and not private.is_owner((v->>'event')::uuid) then raise exception 'Sin permiso' using errcode='42501'; end if;
  select * into v_t from tickets where id=(v->>'id')::uuid;
  select greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid) into v_due from orders o where o.id=v_t.order_id;
  select count(*) into v_size from tickets where pass_id=v_t.id;
  if v_t.pass_id=v_t.id and v_size>1 then
    return private.pass_enter(v_t.id,p_count,p_gate,p_device,false,now())
      || jsonb_build_object('fijo',(v->>'fijo')::boolean,'balance_due',coalesce(v_due,0));
  end if;
  return check_in(v_t.id,p_gate,p_device,false,now()) || jsonb_build_object('fijo',(v->>'fijo')::boolean);
end $$;
revoke execute on function public.pass_check(text,text,text,int) from public,anon;
grant execute on function public.pass_check(text,text,text,int) to authenticated;

create or replace function public.pass_admit(p_pass uuid,p_count int,p_gate text,p_device text) returns jsonb
language plpgsql security definer set search_path=public,extensions as $$
declare v_due int;
begin
  select greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid) into v_due
    from tickets t join orders o on o.id=t.order_id where t.id=p_pass;
  return private.pass_enter(p_pass,p_count,p_gate,p_device,false,now())
    || jsonb_build_object('manual',true,'balance_due',coalesce(v_due,0));
end $$;
revoke execute on function public.pass_admit(uuid,int,text,text) from public,anon;
grant execute on function public.pass_admit(uuid,int,text,text) to authenticated;

drop function public.door_list_v2(uuid);
create function public.door_list_v2(p_event uuid)
returns table(ticket_id uuid,pass_id uuid,holder_name text,holder_dni text,type_name text,status ticket_status,
  blocked boolean,verify_key text,used_at timestamptz,vip boolean,deadline timestamptz,balance_due int)
language sql stable security definer set search_path=public,extensions as $$
  select t.id,coalesce(t.pass_id,t.id),t.holder_name,t.holder_dni,tt.name,t.status,
    exists(select 1 from blacklist bl where bl.event_id=t.event_id and bl.dni=t.holder_dni),
    private.qr_key(s.secret),t.used_at,tt.vip,private.night_deadline(e.starts_at,bt.entry_until),
    greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid)
  from tickets t
  join ticket_secrets s on s.ticket_id=t.id
  join ticket_types tt on tt.id=t.ticket_type_id
  join batches bt on bt.id=t.batch_id
  join events e on e.id=t.event_id
  join orders o on o.id=t.order_id
  where t.event_id=p_event and (private.has_role(p_event,'puerta') or private.is_owner(p_event));
$$;
revoke execute on function public.door_list_v2(uuid) from public,anon;
grant execute on function public.door_list_v2(uuid) to authenticated;
