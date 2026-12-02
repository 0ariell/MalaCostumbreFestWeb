-- APLICADA en Supabase (versión 20261021020105).
-- Orden de las entradas en la web y en el panel, elegido por el dueño (las tandas no cambian).
-- Recibe la lista completa de entradas en el orden nuevo y las numera de a 10 en una sola vez.
create function public.reorder_ticket_types(p_event uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'No hay entradas para ordenar.' using errcode = '22023'; end if;
  if (select count(distinct x) from unnest(p_ids) x) <> array_length(p_ids, 1) then raise exception 'Hay una entrada repetida.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from ticket_types t where t.id = x and t.event_id = p_event)) then
    raise exception 'Una de las entradas no es de este evento.' using errcode = '22023';
  end if;
  update ticket_types t set sort_order = o.n * 10
    from unnest(p_ids) with ordinality as o(id, n)
   where t.id = o.id and t.sort_order is distinct from o.n * 10;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'entradas.orden', 'ticket_types', p_event::text,
          jsonb_build_object('orden', (select jsonb_agg(t.name order by o.n) from unnest(p_ids) with ordinality as o(id, n) join ticket_types t on t.id = o.id)));
end $$;
revoke all on function public.reorder_ticket_types(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_ticket_types(uuid, uuid[]) to authenticated;
