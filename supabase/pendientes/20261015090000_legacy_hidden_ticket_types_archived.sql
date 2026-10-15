-- Reaprovechar nombres de entradas que quedaron ocultas antes de que el archivado persistente existiera.
-- En los casos legacy de borrado/ocultación con ventas históricas, el nombre debe quedar liberado igual que un tipo archivado.

update public.ticket_types t
set archived_at = coalesce(t.updated_at, now()), active = false, sellable = false
where t.archived_at is null
  and t.active = false
  and t.sellable = false
  and (
    lower(btrim(t.name)) = 'free pass'
    or exists (select 1 from public.order_items oi where oi.ticket_type_id = t.id)
    or exists (select 1 from public.tickets tk where tk.ticket_type_id = t.id)
  );

-- El nombre de una entrada solo queda reservado mientras el tipo sigue activo/visible o está oculto pero no archivado.
drop index if exists public.ticket_types_event_name_uq;
create unique index ticket_types_event_name_uq
  on public.ticket_types (event_id, lower(btrim(name)))
  where archived_at is null;

create index if not exists ticket_types_event_archived_idx
  on public.ticket_types (event_id, archived_at)
  where archived_at is not null;
