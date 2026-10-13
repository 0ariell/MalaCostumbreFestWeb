-- =============================================================================
-- APLICADA en Supabase el 13/10/2026 (versión 20261013142953) · Dos dueños trabajando a la vez
--
-- 1. El ORDEN de tipos de entrada y tandas lo asigna la base, con un bloqueo
--    sobre el padre: si los dos dueños crean una tanda al mismo tiempo, quedan
--    1, 2, 3… sin repetidos (el orden define qué tanda se vende primero).
-- 2. Nombres únicos (sin distinguir mayúsculas): un doble clic o dos dueños
--    creando "General" a la vez no generan duplicados; el segundo recibe
--    "Ya existe".
-- 3. data_version(evento): un número que cambia cuando cambia algo del evento.
--    El panel lo consulta cada pocos segundos (una consulta mínima) y, si
--    cambió, recarga: lo que hace un dueño le aparece al otro enseguida.
--    Solo responde a quien tiene un rol en el evento.
-- =============================================================================

-- 1. Orden asignado por la base
create or replace function private.trg_next_sort_order() returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_table_name = 'ticket_types' then
    perform 1 from events where id = new.event_id for update;           -- serializa altas del mismo evento
    select coalesce(max(sort_order), 0) + 1 into new.sort_order from ticket_types where event_id = new.event_id;
  else
    perform 1 from ticket_types where id = new.ticket_type_id for update; -- serializa altas del mismo tipo
    select coalesce(max(sort_order), 0) + 1 into new.sort_order from batches where ticket_type_id = new.ticket_type_id;
  end if;
  return new;
end $$;
revoke execute on function private.trg_next_sort_order() from public, anon, authenticated;
create trigger ticket_types_sort_order before insert on ticket_types for each row execute function private.trg_next_sort_order();
create trigger batches_sort_order before insert on batches for each row execute function private.trg_next_sort_order();

-- 2. Nombres únicos
create unique index ticket_types_event_name_uq on ticket_types (event_id, lower(btrim(name)));
create unique index batches_type_name_uq on batches (ticket_type_id, lower(btrim(name)));
create unique index bar_products_event_name_uq on bar_products (event_id, lower(btrim(name)));

-- 3. Versión de datos para sincronizar paneles
create or replace function public.data_version(p_event uuid) returns text
language sql stable security definer set search_path = public, extensions as $$
  select case when exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role <> 'cliente')
  then concat_ws(':',
    (select coalesce(max(id), 0) from audit_log where event_id = p_event),
    (select count(*) from orders where event_id = p_event),
    (select coalesce(max(paid_at)::text, '-') from orders where event_id = p_event),
    (select count(*) from checkins where event_id = p_event),
    (select count(*) from cash_ledger where event_id = p_event),
    (select count(*) from guest_list where event_id = p_event),
    (select count(*) from bar_sales where event_id = p_event))
  end;
$$;
revoke execute on function public.data_version(uuid) from public, anon;
grant execute on function public.data_version(uuid) to authenticated;
