-- APLICADA en Supabase el 13/10/2026 en dos partes: 20261013204611_aforo_unico (disparador) y 20261013204635_contracargos_y_pago_tardio (confirm_mp_payment).
-- Aforo único y contracargos (plan 13 · B.9).
--
-- (a) Aforo: antes solo la compra online nueva miraba el aforo del evento. El pago tardío (reserva
--     vencida que se vuelve a tomar) y la venta en efectivo solo miraban el cupo de la tanda.
--     Ahora lo controla la base en un solo lugar: cualquier aumento de vendidas+reservadas de una
--     tanda verifica el aforo del evento, con el evento bloqueado (las ventas simultáneas se ordenan).
-- (b) Pago tardío sin aforo: en vez de fallar (y que Mercado Pago reintente para siempre), queda
--     "sin cupo" para devolver, igual que cuando la tanda está llena.
-- (c) Devolución o contracargo avisado por Mercado Pago: también anula el saldo de barra
--     (antes solo lo hacía la devolución desde el panel).

create or replace function private.enforce_capacity() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_event uuid; v_cap int; v_used int;
begin
  if new.sold + new.reserved <= old.sold + old.reserved then return new; end if;
  select t.event_id into v_event from ticket_types t where t.id = new.ticket_type_id;
  select capacity into v_cap from events where id = v_event for update;
  select coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit), 0)
    into v_used
    from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_event;
  if v_used > v_cap then raise exception 'No quedan lugares: se llegó al aforo del evento.' using errcode = '22023'; end if;
  return new;
end $$;
drop trigger if exists batches_capacity on batches;
create trigger batches_capacity before update of sold, reserved on batches
  for each row execute function private.enforce_capacity();

create or replace function public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_ok boolean := true;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;

  if p_status = 'approved' then
    if v_o.status = 'pagada' then return 'repetido'; end if;
    if round(p_amount) <> v_o.total or coalesce(p_currency, '') <> 'ARS' then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.monto_distinto', 'orders', p_order::text, jsonb_build_object('mp_payment_id', p_payment_id, 'monto', p_amount, 'moneda', p_currency, 'total', v_o.total));
      return 'monto_distinto';
    end if;
    if v_o.status = 'expirada' then
      -- Pagó después de que venció la reserva: si todavía hay cupo (tanda y aforo), se le da; si no, queda para devolver.
      for v_i in select * from order_items where order_id = p_order loop
        if not exists (select 1 from batches where id = v_i.batch_id and sold + reserved + v_i.quantity <= quota) then v_ok := false; end if;
      end loop;
      if v_ok then
        begin
          for v_i in select * from order_items where order_id = p_order loop
            update batches set reserved = reserved + v_i.quantity where id = v_i.batch_id;
          end loop;
        exception when sqlstate '22023' then v_ok := false;   -- aforo del evento completo
        end;
      end if;
      if not v_ok then
        update orders set status = 'anulada', mp_payment_id = p_payment_id where id = p_order;
        insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
        values (v_o.event_id, null, 'pago.sin_cupo', 'orders', p_order::text, jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'accion', 'devolver el pago'));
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
    if v_o.status = 'pagada' then
      update orders set status = 'reembolsada' where id = p_order;
      update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
      update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
      for v_i in select * from order_items where order_id = p_order loop
        update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
      end loop;
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.' || p_status, 'orders', p_order::text, jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total));
    end if;
    return 'devuelto';
  end if;
  return 'sin_cambios';
end $$;
revoke execute on function public.confirm_mp_payment(uuid, text, text, numeric, text) from public, anon, authenticated;
