-- =============================================================================
-- APLICADA en Supabase el 13/10/2026 (versión 20261013154035) · Respaldos
--
-- No perder datos aunque alguien borre o cambie algo por error:
--  · private.take_backup(evento): foto completa del evento (incluye claves de
--    QR para poder restaurar entradas) en private.backups, que no se expone por
--    la API. 14 lugares en carrusel: cada día pisa el de hace 14 días (sin borrar).
--  · backup_export(evento): el dueño descarga desde el panel una copia completa
--    (sin claves de QR). Corre con sus permisos: solo el owner ve todo.
-- El plan gratis de Supabase no incluye copias descargables: esto lo cubre.
-- =============================================================================

create table if not exists private.backups (
  slot      int primary key check (slot between 0 and 13),
  taken_at  timestamptz not null default now(),
  event_id  uuid not null,
  bytes     int not null,
  data      jsonb not null
);
revoke all on private.backups from public, anon, authenticated;

-- Cuerpo común: todo lo del evento como JSON
create or replace function private.event_snapshot(p_event uuid) returns jsonb
language sql stable set search_path = public, extensions as $$
  select jsonb_build_object(
    'tomado', now(),
    'evento', p_event,
    'events',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from events x where x.id = p_event),
    'ticket_types',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from ticket_types x where x.event_id = p_event),
    'batches',          (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'promoters',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from promoters x where x.event_id = p_event),
    'orders',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from orders x where x.event_id = p_event),
    'order_items',      (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from order_items i join orders o on o.id = i.order_id where o.event_id = p_event),
    'tickets',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from tickets x where x.event_id = p_event),
    'wallets',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from wallets x where x.event_id = p_event),
    'wallet_txns',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from guest_list x where x.event_id = p_event),
    'checkins',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from checkins x where x.event_id = p_event),
    'cash_ledger',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from cash_ledger x where x.event_id = p_event),
    'bar_products',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_products x where x.event_id = p_event),
    'bar_sales',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_sales x where x.event_id = p_event),
    'commission_rules', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from commission_rules x where x.event_id = p_event),
    'coupons',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from coupons x where x.event_id = p_event),
    'event_roles',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_roles x where x.event_id = p_event),
    'blacklist',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from blacklist x where x.event_id = p_event),
    'audit_log',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from audit_log x where x.event_id = p_event),
    'profiles',         (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from profiles p where exists (select 1 from event_roles r where r.user_id = p.id and r.event_id = p_event)
                                                                                        or exists (select 1 from orders o where o.buyer_id = p.id and o.event_id = p_event)))
$$;
revoke execute on function private.event_snapshot(uuid) from public, anon, authenticated;

create or replace function private.take_backup(p_event uuid) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_slot int := (current_date - date '2026-01-01') % 14;
begin
  v := private.event_snapshot(p_event) || jsonb_build_object('ticket_secrets',
    (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from ticket_secrets s join tickets t on t.id = s.ticket_id where t.event_id = p_event));
  insert into private.backups (slot, taken_at, event_id, bytes, data) values (v_slot, now(), p_event, octet_length(v::text), v)
  on conflict (slot) do update set taken_at = excluded.taken_at, event_id = excluded.event_id, bytes = excluded.bytes, data = excluded.data;
  return v_slot;
end $$;
revoke execute on function private.take_backup(uuid) from public, anon, authenticated;

create or replace function public.backup_export(p_event uuid) returns jsonb
language plpgsql stable security invoker set search_path = public, extensions as $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo el dueño puede descargar el respaldo' using errcode = '42501'; end if;
  return private.event_snapshot(p_event);
end $$;
revoke execute on function public.backup_export(uuid) from public, anon;
grant execute on function public.backup_export(uuid) to authenticated;
grant execute on function private.event_snapshot(uuid) to authenticated;
