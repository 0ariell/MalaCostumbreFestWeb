-- APLICADA en Supabase (versión 20261031074621).
-- Tiempo real para todo el panel: cuando cambia algo de una fiesta, la base avisa al instante por un canal privado
-- ("cambios:<id de la fiesta>"). El aviso dice solo QUÉ tabla cambió, nunca los datos: cada pantalla vuelve a pedir
-- lo suyo con sus permisos de siempre. Escuchan solo las personas del equipo de esa fiesta (no los clientes).
-- Un mismo cambio grande (por ejemplo, 250 compras de prueba) manda un solo aviso por tabla. Sin borrados.

-- Quién puede escuchar el canal de cambios de una fiesta: alguien del equipo (cualquier rol que no sea cliente).
create function private.changes_ok(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_topic like 'cambios:%' and exists (
    select 1 from event_roles r
     where r.event_id::text = substring(p_topic from 9) and r.user_id = (select auth.uid()) and r.active and r.role <> 'cliente'
  ), false)
$$;
revoke all on function private.changes_ok(text) from public, anon;
grant execute on function private.changes_ok(text) to authenticated;

-- El aviso. Corre después de cada cambio y nunca hace fallar el cambio.
create function private.notify_change() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_row record; v_ev uuid; v_key text;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  if tg_table_name = 'events' then v_ev := v_row.id;
  elsif tg_table_name = 'batches' then select event_id into v_ev from ticket_types where id = v_row.ticket_type_id;
  elsif tg_table_name = 'wallet_txns' then select event_id into v_ev from wallets where id = v_row.wallet_id;
  else v_ev := v_row.event_id;
  end if;
  if v_ev is null then return null; end if;
  -- Un aviso por tabla y fiesta en cada transacción: llega cuando se confirma el cambio.
  v_key := 'mc_cambio.t' || md5(tg_table_name || v_ev::text);
  if current_setting(v_key, true) = '1' then return null; end if;
  perform set_config(v_key, '1', true);
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return null; end if;
  begin
    execute 'select realtime.send($1, $2, $3, true)' using jsonb_build_object('t', tg_table_name), 'cambio', 'cambios:' || v_ev::text;
  exception when others then null; -- Avisar nunca rompe una venta, un ingreso ni un pago.
  end;
  return null;
end $$;
revoke all on function private.notify_change() from public, anon, authenticated;

do $d$
declare t text;
begin
  foreach t in array array[
    'events', 'ticket_types', 'batches', 'orders', 'tickets', 'wallets', 'wallet_txns', 'promoters', 'event_roles',
    'event_invitations', 'blacklist', 'coupons', 'commission_rules', 'guest_list', 'checkins', 'cash_ledger', 'audit_log',
    'bar_products', 'bar_product_costs', 'bar_sales', 'bar_shifts', 'bar_closings', 'bar_withdrawals', 'bar_void_requests',
    'bar_stock_counts', 'benefits', 'benefit_links', 'promoter_goals', 'promoter_payouts', 'sales_links', 'qr_scans',
    'mp_payments', 'recon_items', 'regret_requests', 'inbound_emails', 'mail_outbox', 'event_incidents', 'event_reminders',
    'sandbox_accounts'] loop
    if to_regclass('public.' || t) is not null and not exists (
      select 1 from pg_trigger where tgname = 'zz_avisar_cambio' and tgrelid = ('public.' || t)::regclass) then
      execute format('create trigger zz_avisar_cambio after insert or update or delete on public.%I for each row execute function private.notify_change()', t);
    end if;
  end loop;
end $d$;

-- Permiso para escuchar (solo si el proyecto tiene Realtime: la base de pruebas local no lo tiene).
-- Nadie puede mandar avisos falsos por este canal: no hay permiso de escritura para "cambios:".
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute $p$create policy cambios_read on realtime.messages for select to authenticated
      using (realtime.messages.extension = 'broadcast' and private.changes_ok(realtime.topic()))$p$;
  end if;
end $$;
