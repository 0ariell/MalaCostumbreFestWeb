-- =============================================================================
-- Respaldos: no perder datos aunque alguien borre o cambie algo por error.
--
-- 1. Respaldo automático diario (06:00 de Argentina) dentro de la base, en un
--    esquema privado que no se expone por la API. Se guardan los últimos 14.
--    Incluye todo lo del evento (también las claves de los QR, para poder
--    restaurar entradas).
-- 2. backup_export(evento): el dueño descarga desde el panel una copia completa
--    (sin claves de QR) para guardarla fuera de Supabase. Corre con los
--    permisos de quien la llama: solo el owner ve todo.
-- El plan gratis de Supabase no incluye copias descargables: esto lo cubre.
-- =============================================================================

create table if not exists private.backups (
  id        bigint generated always as identity primary key,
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

-- 1. Respaldo diario (con permisos de sistema; no se puede llamar desde la API)
create or replace function private.take_backup(p_event uuid) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_id bigint;
begin
  -- Las claves de los QR van solo en el respaldo interno (para poder restaurar entradas).
  v := private.event_snapshot(p_event) || jsonb_build_object('ticket_secrets',
    (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from ticket_secrets s join tickets t on t.id = s.ticket_id where t.event_id = p_event));
  insert into private.backups (event_id, bytes, data) values (p_event, octet_length(v::text), v) returning id into v_id;
  delete from private.backups where event_id = p_event
    and id not in (select id from private.backups where event_id = p_event order by id desc limit 14);
  return v_id;
end $$;
revoke execute on function private.take_backup(uuid) from public, anon, authenticated;

-- 2. Descarga del dueño (con sus permisos: RLS decide qué ve)
create or replace function public.backup_export(p_event uuid) returns jsonb
language plpgsql stable security invoker set search_path = public, extensions as $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo el dueño puede descargar el respaldo' using errcode = '42501'; end if;
  return private.event_snapshot(p_event);
end $$;
revoke execute on function public.backup_export(uuid) from public, anon;
grant execute on function public.backup_export(uuid) to authenticated;
grant execute on function private.event_snapshot(uuid) to authenticated;

-- Programación diaria (solo donde existe pg_cron, o sea en Supabase; en pruebas locales se saltea)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'respaldo-diario';
    perform cron.schedule('respaldo-diario', '0 9 * * *',
      $job$select private.take_backup(id) from public.events$job$);
  end if;
end $do$;
