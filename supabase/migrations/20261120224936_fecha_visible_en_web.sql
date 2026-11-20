-- APLICADA en Supabase (versión 20261120224936).
-- Mostrar u ocultar una fecha en la web desde el panel (pedido del dueño, 20/11/2026), aparte de si la venta está abierta.
-- settings.web_hidden = true: la web no la lista ni la abre por defecto. El equipo la sigue viendo en el panel.
create or replace function public.owner_set_web_visible(p_event uuid, p_visible boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede mostrar u ocultar la fecha.' using errcode = '42501'; end if;
  update events set settings = case when p_visible then coalesce(settings, '{}'::jsonb) - 'web_hidden'
                                    else coalesce(settings, '{}'::jsonb) || '{"web_hidden": true}'::jsonb end
   where id = p_event;
  perform private.audit(p_event, 'evento.web', 'event', p_event::text, jsonb_build_object('visible', p_visible));
end $$;
revoke all on function public.owner_set_web_visible(uuid, boolean) from public, anon;
grant execute on function public.owner_set_web_visible(uuid, boolean) to authenticated;

create or replace function public.my_events()
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue, 'status', e.status,
      'cover', e.settings->>'cover', 'capacity', e.capacity,
      'bar', coalesce((e.settings->>'bar_enabled')::boolean, true), 'door', coalesce((e.settings->>'door_enabled')::boolean, true),
      'web', not coalesce((e.settings->>'web_hidden')::boolean, false),
      'roles', (select jsonb_agg(distinct r.role) from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active),
      'sold', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'quota', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end
    ) x
    from events e
   where not e.is_sandbox
     and exists (select 1 from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active and r.role <> 'cliente')
  ) s
$function$;
