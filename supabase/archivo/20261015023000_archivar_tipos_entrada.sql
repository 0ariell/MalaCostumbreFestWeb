-- Archivar tipos conserva ventas y entradas históricas, pero libera el nombre para reutilizarlo.
alter table public.ticket_types add column if not exists archived_at timestamptz;

-- Migra los archivados que la interfaz anterior guardaba dentro de events.settings.
update public.ticket_types t
set archived_at = coalesce(t.updated_at, now()), active = false, sellable = false
from public.events e
where e.id = t.event_id
  and t.archived_at is null
  and exists (
    select 1
    from jsonb_array_elements_text(
      case when jsonb_typeof(e.settings -> 'archivedTypes') = 'array'
        then e.settings -> 'archivedTypes' else '[]'::jsonb end
    ) archived(id)
    where archived.id = t.id::text
  );

-- FREE PASS fue eliminado antes de que el archivado persistente existiera. Sus entradas siguen vigentes.
update public.ticket_types t
set archived_at = coalesce(t.updated_at, now()), active = false, sellable = false
where t.archived_at is null
  and lower(btrim(t.name)) = 'free pass'
  and t.active = false
  and t.sellable = false
  and (exists (select 1 from public.order_items oi where oi.ticket_type_id = t.id)
    or exists (select 1 from public.tickets tk where tk.ticket_type_id = t.id));

drop index if exists public.ticket_types_event_name_uq;
create unique index ticket_types_event_name_uq
  on public.ticket_types (event_id, lower(btrim(name)))
  where archived_at is null;

create index ticket_types_event_archived_idx
  on public.ticket_types (event_id, archived_at)
  where archived_at is not null;

