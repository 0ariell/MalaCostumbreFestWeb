-- APLICADA en Supabase (versión 20261122134508).
-- ¿Qué fecha? más útil (pedido del dueño, 22/11/2026):
--  * my_events suma, solo para dueños y organizadores, lo recaudado por entradas (compras pagadas + saldos de señas)
--    y cuántas personas ya entraron (QR usados); así las tarjetas y la comparación entre fechas no obligan a abrir cada una.
--  * owner_event_options: los dueños cambian opciones de una fecha sin abrirla (mostrar en la web, mostrar cuántas quedan).
--    Solo toca esas claves de settings; lo que no se manda (null) no cambia.
create or replace function public.owner_event_options(p_event uuid, p_web boolean default null, p_show_remaining boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede cambiar esta fecha.' using errcode = '42501'; end if;
  select coalesce(settings, '{}'::jsonb) into v from events where id = p_event for update;
  if p_web is not null then v := case when p_web then v - 'web_hidden' else v || '{"web_hidden": true}'::jsonb end; end if;
  if p_show_remaining is not null then v := case when p_show_remaining then v || '{"show_remaining": true}'::jsonb else v - 'show_remaining' end; end if;
  update events set settings = v where id = p_event;
  perform private.audit(p_event, 'evento.opciones', 'event', p_event::text,
    jsonb_strip_nulls(jsonb_build_object('web', p_web, 'quedan', p_show_remaining)));
end $$;
revoke all on function public.owner_event_options(uuid, boolean, boolean) from public, anon;
grant execute on function public.owner_event_options(uuid, boolean, boolean) to authenticated;

create or replace function public.my_events()
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue, 'status', e.status,
      'cover', e.settings->>'cover', 'capacity', e.capacity,
      'bar', coalesce((e.settings->>'bar_enabled')::boolean, true), 'door', coalesce((e.settings->>'door_enabled')::boolean, true),
      'web', not coalesce((e.settings->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((e.settings->>'show_remaining')::boolean, false),
      'roles', (select jsonb_agg(distinct r.role) from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active),
      'sold', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'quota', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'revenue', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(o.total + coalesce(o.balance_paid, 0)), 0) from orders o where o.event_id = e.id and o.status = 'pagada') end,
      'inside', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select count(*) from tickets t where t.event_id = e.id and t.used_at is not null) end
    ) x
    from events e
   where not e.is_sandbox
     and exists (select 1 from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active and r.role <> 'cliente')
  ) s
$function$;
