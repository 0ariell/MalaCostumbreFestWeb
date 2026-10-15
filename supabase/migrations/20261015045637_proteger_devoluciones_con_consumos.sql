-- Un cobro principal no se puede liquidar como devolución total cuando ya
-- financió una venta de barra o un beneficio emitido con esa compra fue usado.
create or replace function private.order_has_consumed_value(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tickets t
    join public.bar_sales s on s.wallet_id = t.wallet_id
    where t.order_id = p_order and t.wallet_id is not null
      and s.from_wallet > 0 and s.voided_at is null
  ) or exists (
    select 1 from public.benefit_links l
    join public.bar_sales s on s.perk_link = l.id
    where l.order_id = p_order and s.voided_at is null
  );
$$;
revoke all on function private.order_has_consumed_value(uuid) from public, anon, authenticated;

create or replace function public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_ok boolean := true; v_other_order uuid; v_needs_manual boolean := false;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;

  if p_payment_id is not null then
    select order_id into v_other_order
      from payment_attempts
     where provider = 'mercadopago' and provider_payment_id = p_payment_id
     for update;
    if found and v_other_order <> p_order then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.identidad_invalida', 'orders', p_order::text,
              jsonb_build_object('mp_payment_id', p_payment_id, 'otra_orden', v_other_order));
      return 'pago_asociado_a_otra_orden';
    end if;

    insert into payment_attempts (provider_payment_id, order_id, event_id, status, amount, currency, approved_at, refunded_at)
    values (p_payment_id, p_order, v_o.event_id, p_status, coalesce(p_amount, 0), p_currency,
            case when p_status = 'approved' then now() end,
            case when p_status in ('refunded', 'charged_back') then now() end)
    on conflict (provider, provider_payment_id) do update set
      status = case
        when payment_attempts.status in ('refunded', 'charged_back') and excluded.status not in ('refunded', 'charged_back')
          then payment_attempts.status
        else excluded.status
      end,
      amount = excluded.amount,
      currency = excluded.currency,
      approved_at = coalesce(payment_attempts.approved_at, excluded.approved_at),
      refunded_at = coalesce(payment_attempts.refunded_at, excluded.refunded_at),
      updated_at = now();
  end if;

  if p_status = 'approved' then
    if v_o.status = 'pagada' then
      if v_o.mp_payment_id = p_payment_id then return 'repetido'; end if;
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.duplicado', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'pago_principal', v_o.mp_payment_id, 'monto', p_amount, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.duplicado' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'pago_duplicado';
    end if;
    if round(p_amount) <> v_o.total or coalesce(p_currency, '') <> 'ARS' then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.monto_distinto', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'monto', p_amount, 'moneda', p_currency, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.monto_distinto' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'monto_distinto';
    end if;
    if v_o.status = 'expirada' then
      for v_i in select * from order_items where order_id = p_order loop
        if not exists (select 1 from batches where id = v_i.batch_id and sold + reserved + v_i.quantity <= quota) then v_ok := false; end if;
      end loop;
      if v_ok then
        begin
          for v_i in select * from order_items where order_id = p_order loop
            update batches set reserved = reserved + v_i.quantity where id = v_i.batch_id;
          end loop;
        exception when sqlstate '22023' then v_ok := false;
        end;
      end if;
      if not v_ok then
        update orders set status = 'anulada', mp_payment_id = p_payment_id where id = p_order;
        insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
        select v_o.event_id, null, 'pago.sin_cupo', 'orders', p_order::text,
               jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'accion', 'devolver el pago')
         where not exists (
           select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
             and a.action = 'pago.sin_cupo' and a.detail->>'mp_payment_id' = p_payment_id
         );
        return 'sin_cupo';
      end if;
      update orders set status = 'pendiente' where id = p_order;
    end if;
    if v_o.status not in ('pendiente', 'expirada') then return 'estado_' || v_o.status; end if;
    perform confirm_payment(p_order, p_payment_id, true);
    return 'aprobado';
  elsif p_status in ('rejected', 'cancelled') then
    if v_o.status = 'pendiente' then perform confirm_payment(p_order, null, false); end if;
    return 'rechazado';
  elsif p_status in ('refunded', 'charged_back') then
    -- Solo el cobro que emitió las entradas puede invalidarlas.
    if v_o.status = 'pagada' and v_o.mp_payment_id = p_payment_id then
      if private.order_has_consumed_value(p_order) then
        v_needs_manual := true;
      else
        update orders set status = 'reembolsada' where id = p_order;
        update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
        update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
        for v_i in select * from order_items where order_id = p_order loop
          update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
        end loop;
      end if;
    end if;
    insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
    select v_o.event_id, null, 'pago.' || p_status, 'orders', p_order::text,
           jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total,
                              'pago_principal', v_o.mp_payment_id)
     where not exists (
       select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
         and a.action = 'pago.' || p_status and a.detail->>'mp_payment_id' = p_payment_id
     );
    return case when v_needs_manual then 'requiere_ajuste_manual' else 'devuelto' end;
  end if;
  return 'sin_cambios';
end $$;
revoke execute on function public.confirm_mp_payment(uuid, text, text, numeric, text) from public, anon, authenticated;

create or replace function public.refund_info(p_order uuid, p_actor uuid, p_payment_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_o orders; v_pay text; v_attempt payment_attempts;
begin
  select * into v_o from orders where id = p_order;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not exists (select 1 from event_roles r where r.event_id = v_o.event_id and r.user_id = p_actor and r.active and r.role = 'owner') then
    raise exception 'Solo un dueño puede devolver pagos.' using errcode = '42501';
  end if;
  if v_o.channel <> 'online' or v_o.pay_method <> 'mp' then raise exception 'Esta compra no se devuelve por Mercado Pago.' using errcode = '22023'; end if;

  if p_payment_id is null then v_pay := v_o.mp_payment_id; else v_pay := p_payment_id; end if;
  if v_pay is null then
    select provider_payment_id into v_pay from payment_attempts
     where order_id = p_order and provider = 'mercadopago' and status = 'approved'
     order by approved_at desc nulls last, created_at desc limit 1;
  end if;
  if v_pay is null then raise exception 'Esta compra no tiene un pago para devolver.' using errcode = '22023'; end if;
  if v_o.status = 'pagada' and v_pay = v_o.mp_payment_id
     and private.order_has_consumed_value(p_order) then
    raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
  end if;

  select * into v_attempt from payment_attempts
   where provider = 'mercadopago' and provider_payment_id = v_pay and order_id = p_order;
  if found and v_attempt.status in ('refunded', 'charged_back') then
    raise exception 'Este pago ya fue devuelto.' using errcode = '22023';
  end if;
  if not found and v_pay is distinct from v_o.mp_payment_id and not exists (
    select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
      and a.detail->>'mp_payment_id' = v_pay
  ) then raise exception 'Ese pago no pertenece a esta compra.' using errcode = '22023'; end if;
  if exists (select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action in ('pago.devuelto', 'pago.refunded', 'pago.charged_back') and a.detail->>'mp_payment_id' = v_pay) then
    raise exception 'Este pago ya fue devuelto.' using errcode = '22023';
  end if;
  if v_pay = v_o.mp_payment_id and exists (select 1 from tickets where order_id = p_order and status = 'usada') then
    raise exception 'Una de las entradas ya ingresó: no se puede devolver.' using errcode = '22023';
  end if;
  return jsonb_build_object('payment_id', v_pay, 'status', v_o.status, 'total', coalesce(v_attempt.amount, v_o.total));
end $$;
revoke execute on function public.refund_info(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;
  if v_o.status = 'pagada' and p_payment_id = v_o.mp_payment_id then
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    update orders set status = 'reembolsada' where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
  end if;
  update payment_attempts set status = 'refunded', refunded_at = coalesce(refunded_at, now()), updated_at = now()
   where provider = 'mercadopago' and provider_payment_id = p_payment_id and order_id = p_order;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  select v_o.event_id, p_actor, 'pago.devuelto', 'orders', p_order::text,
         jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'comprador', v_o.buyer_name)
   where not exists (
     select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action = 'pago.devuelto' and a.detail->>'mp_payment_id' = p_payment_id
   );
  return 'devuelto';
end $$;
revoke execute on function public.mark_order_refunded(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.void_order(p_order uuid, p_refunded boolean default false, p_note text default null) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_new order_status;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede anular compras.' using errcode = '42501'; end if;

  if v_o.status = 'pendiente' then
    perform confirm_payment(p_order, null, false);       -- libera la reserva igual que cuando vence
    update orders set status = 'anulada' where id = p_order;
    v_new := 'anulada';
  elsif v_o.status = 'pagada' then
    if exists (select 1 from tickets where order_id = p_order and status = 'usada') then
      raise exception 'Alguien ya entró con esta compra: no se puede anular.' using errcode = '22023';
    end if;
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    v_new := case when p_refunded then 'reembolsada'::order_status else 'anulada'::order_status end;
    update orders set status = v_new where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
  else
    raise exception 'Esta compra ya está %.', v_o.status using errcode = '22023';
  end if;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'venta.anulada', 'orders', p_order::text,
          jsonb_build_object('estado', v_new, 'antes', v_o.status, 'devuelta', p_refunded, 'nota', nullif(btrim(coalesce(p_note, '')), ''),
                             'total', v_o.total, 'comprador', v_o.buyer_name));
  return v_new::text;
end $$;
revoke all on function public.void_order(uuid, boolean, text) from public, anon;
grant execute on function public.void_order(uuid, boolean, text) to authenticated;
