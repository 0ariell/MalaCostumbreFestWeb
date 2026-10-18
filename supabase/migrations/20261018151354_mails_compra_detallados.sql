-- APLICADA en Supabase (versión 20261018151354).
-- Mails de compra con el detalle de lo que compraron: tipo (mesa, voucher, general), cuánto pagaron,
-- seña y saldo pendiente con vencimiento. La seña ahora también manda su mail con el QR.

-- 1) Cada pase lleva el tipo y el detalle (ej. "Sillón") para personalizar el mail.
create or replace function private.mail_pass(p_lead uuid)
returns jsonb language sql stable security definer set search_path = public, extensions as $function$
  select jsonb_build_object('holder',l.holder_name,'type',tt.name,'vip',tt.vip,'kind',tt.kind::text,'detail',coalesce(tt.detail,''),
    'people',(select count(*) from tickets m where coalesce(m.pass_id,m.id)=l.id and m.status='valida'),
    'until',b.entry_until,'credit',coalesce(w.balance,0),'token',private.qr_static(l.id))
  from tickets l join ticket_types tt on tt.id=l.ticket_type_id left join batches b on b.id=l.batch_id
    left join wallets w on w.id=l.wallet_id
  where l.id=p_lead and l.id=coalesce(l.pass_id,l.id) and l.status='valida'
$function$;

-- 2) El mail de compra recibe los importes de la orden.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.mail_prepare(uuid,uuid)'::regprocedure), chr(13), '');
  a := E'  elsif r.kind in (\'recibida\', \'reenvio\') then';
  b := E'    if r.kind = \'compra\' and v_o.id is not null then\n'
    || E'      v_extra := jsonb_build_object(\'order\', jsonb_build_object(\'code\', v_o.short_code, \'subtotal\', v_o.subtotal, \'fees\', v_o.fees, \'coupon\', v_o.coupon_code,\n'
    || E'        \'total\', coalesce(v_o.contract_total, v_o.total), \'paid\', v_o.total + coalesce(v_o.balance_paid, 0),\n'
    || E'        \'balance\', greatest(coalesce(v_o.contract_total, v_o.total) - v_o.total - coalesce(v_o.balance_paid, 0), 0),\n'
    || E'        \'balance_due_at\', v_o.balance_due_at, \'pay_method\', v_o.pay_method,\n'
    || E'        \'stage\', case when r.dedupe like \'sena:%\' then \'sena\' when coalesce(v_o.balance_paid, 0) > 0 then \'saldo\' else \'completa\' end,\n'
    || E'        \'items\', (select string_agg(i.quantity || \'× \' || tt.name, \', \' order by tt.sort_order) from order_items i join ticket_types tt on tt.id = i.ticket_type_id where i.order_id = v_o.id)));\n'
    || E'    end if;\n' || a;
  if (length(v) - length(replace(v, a, ''))) <> length(a) or position('v_extra' in v) = 0 then raise exception 'mail_prepare cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;

-- 3) Al pagar la seña también sale el mail (con el QR y lo que falta pagar).
create or replace function private.trg_mail_order() returns trigger
language plpgsql security definer set search_path = public, extensions as $function$
declare v_changed boolean:=tg_op='INSERT' or old.status is distinct from new.status;
begin
  if new.status='pagada' and v_changed and coalesce(new.contract_total,new.total)<=new.total+new.balance_paid then
    perform private.mail_enqueue(new.event_id,'compra',new.buyer_email,new.id,null,'compra:'||new.id);
  elsif new.status='pagada' and v_changed then
    perform private.mail_enqueue(new.event_id,'compra',new.buyer_email,new.id,null,'sena:'||new.id);
  elsif new.status='pendiente' and new.pay_method='transferencia' and (tg_op='INSERT' or old.pay_method is distinct from new.pay_method) then
    perform private.mail_enqueue(new.event_id,'transferencia',new.buyer_email,new.id,null,'transferencia:'||new.id);
  elsif new.status='expirada' and v_changed and (new.pay_method='transferencia' or new.contract_total is not null) then
    perform private.mail_enqueue(new.event_id,'vencida',new.buyer_email,new.id,null,'vencida:'||new.id);
  elsif new.status='reembolsada' and v_changed then
    perform private.mail_enqueue(new.event_id,'devolucion',new.buyer_email,new.id,null,'devolucion:'||new.id);
  end if;
  return null;
end $function$;

-- 4) Las respuestas a los mails llegan a la Bandeja del panel.
update private.mail_state set reply_to = 'hola@malacostumbrefest.com.ar' where id = 1 and reply_to is distinct from 'hola@malacostumbrefest.com.ar';
