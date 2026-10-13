-- =============================================================================
-- APLICADA en Supabase el 13/10/2026 (versión 20261013145012) · Gastar lo mínimo de Supabase sin perder datos
--
-- El recurso que se agota primero en el plan gratis es el tráfico que sale de la
-- base (egress). Antes, cada cambio hacía que cada panel abierto bajara TODO
-- (~240 KB por panel y por cambio). Ahora:
--   1. updated_at en todas las tablas: el panel pide solo las filas que cambiaron.
--   2. sync_markers(evento): por tabla, "última modificación | cantidad". El panel
--      compara y baja solo las tablas que cambiaron (y de ellas, solo lo nuevo).
--   3. Historial de cambios compacto: guarda solo los campos que cambiaron
--      ({campo: [antes, después]}), no la fila entera dos veces. Los cambios de
--      contadores operativos (vendidas/reservadas de una tanda) no se registran:
--      ya quedan en las órdenes.
-- No se borra ni se resume ningún dato existente.
-- =============================================================================

-- 1. updated_at + trigger que lo actualiza en cada cambio
create or replace function private.trg_touch() returns trigger language plpgsql set search_path = public, extensions as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke execute on function private.trg_touch() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['events','ticket_types','batches','promoters','orders','order_items','tickets','wallets','wallet_txns',
                           'guest_list','checkins','cash_ledger','bar_products','bar_sales','commission_rules','coupons',
                           'event_roles','profiles','blacklist'] loop
    execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.trg_touch()', t || '_touch', t);
  end loop;
end $$ ;

-- Índices para "dame lo que cambió desde X" en las tablas que crecen
create index if not exists tickets_event_updated_idx     on tickets (event_id, updated_at);
create index if not exists orders_event_updated_idx      on orders (event_id, updated_at);
create index if not exists checkins_event_updated_idx    on checkins (event_id, updated_at);
create index if not exists guest_list_event_updated_idx  on guest_list (event_id, updated_at);
create index if not exists cash_ledger_event_updated_idx on cash_ledger (event_id, updated_at);
create index if not exists wallets_event_updated_idx     on wallets (event_id, updated_at);
create index if not exists bar_sales_event_updated_idx   on bar_sales (event_id, updated_at);
create index if not exists wallet_txns_updated_idx       on wallet_txns (wallet_id, updated_at);
create index if not exists audit_log_event_id_idx        on audit_log (event_id, id);

-- 2. Marcadores por tabla (corre con los permisos de quien llama: cada uno ve lo suyo)
create or replace function public.sync_markers(p_event uuid) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select case when exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role <> 'cliente')
  then jsonb_build_object(
    'events',           (select concat(max(updated_at), '|', count(*)) from events where id = p_event),
    'ticket_types',     (select concat(max(updated_at), '|', count(*)) from ticket_types where event_id = p_event),
    'batches',          (select concat(max(b.updated_at), '|', count(*)) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'promoters',        (select concat(max(updated_at), '|', count(*)) from promoters where event_id = p_event),
    'orders',           (select concat(max(updated_at), '|', count(*)) from orders where event_id = p_event),
    'tickets',          (select concat(max(updated_at), '|', count(*)) from tickets where event_id = p_event),
    'wallets',          (select concat(max(updated_at), '|', count(*)) from wallets where event_id = p_event),
    'wallet_txns',      (select concat(max(x.updated_at), '|', count(*)) from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',       (select concat(max(updated_at), '|', count(*)) from guest_list where event_id = p_event),
    'checkins',         (select concat(max(updated_at), '|', count(*)) from checkins where event_id = p_event),
    'cash_ledger',      (select concat(max(updated_at), '|', count(*)) from cash_ledger where event_id = p_event),
    'bar_products',     (select concat(max(updated_at), '|', count(*)) from bar_products where event_id = p_event),
    'bar_sales',        (select concat(max(updated_at), '|', count(*)) from bar_sales where event_id = p_event),
    'commission_rules', (select concat(max(updated_at), '|', count(*)) from commission_rules where event_id = p_event),
    'coupons',          (select concat(max(updated_at), '|', count(*)) from coupons where event_id = p_event),
    'event_roles',      (select concat(max(updated_at), '|', count(*)) from event_roles where event_id = p_event),
    'blacklist',        (select concat(max(updated_at), '|', count(*)) from blacklist where event_id = p_event),
    'profiles',         (select concat(max(updated_at), '|', count(*)) from profiles),
    'audit_log',        (select concat(max(id), '|', count(*)) from audit_log where event_id = p_event))
  end;
$$;
revoke execute on function public.sync_markers(uuid) from public, anon;
grant execute on function public.sync_markers(uuid) to authenticated;

-- 3. Historial compacto
create or replace function private.trg_audit() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_event uuid;
  v_detail jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k, jsonb_build_array(v_old -> k, v_new -> k)), '{}'::jsonb) into v_detail
    from jsonb_object_keys(v_new) k
    where k not in ('updated_at') and (v_old -> k) is distinct from (v_new -> k);
    -- Sin cambios reales, o solo contadores operativos de una tanda: no se registra.
    if v_detail = '{}'::jsonb or (tg_table_name = 'batches' and not exists (
         select 1 from jsonb_object_keys(v_detail) k where k not in ('sold', 'reserved'))) then
      return new;
    end if;
    v_detail := jsonb_build_object('cambios', v_detail);
  elsif tg_op = 'INSERT' then
    v_detail := jsonb_build_object('nuevo', v_new - 'updated_at');
  else
    v_detail := jsonb_build_object('borrado', v_old - 'updated_at');
  end if;
  v_event := case tg_table_name
               when 'events'  then (v_row ->> 'id')::uuid
               when 'batches' then (select t.event_id from ticket_types t where t.id = (v_row ->> 'ticket_type_id')::uuid)
               else (v_row ->> 'event_id')::uuid end;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_event, auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'dni', v_row ->> 'user_id'), v_detail);
  return coalesce(new, old);
end $$;
revoke execute on function private.trg_audit() from public, anon, authenticated;
