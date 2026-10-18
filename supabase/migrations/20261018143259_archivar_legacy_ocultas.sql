-- APLICADA en Supabase (versión 20261018143259).
-- Entradas ocultas de antes del archivado persistente: si están ocultas, no se venden y tienen
-- ventas históricas (o son el viejo FREE PASS), se archivan para liberar el nombre.
-- Es una función para poder correrla de nuevo y probarla; la migración la ejecuta una vez.
create or replace function private.archive_legacy_hidden_types() returns int
language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  update public.ticket_types t
  set archived_at = coalesce(t.updated_at, now()), active = false, sellable = false
  where t.archived_at is null and t.active = false and t.sellable = false
    and (lower(btrim(t.name)) = 'free pass'
      or exists (select 1 from public.order_items oi where oi.ticket_type_id = t.id)
      or exists (select 1 from public.tickets tk where tk.ticket_type_id = t.id));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.archive_legacy_hidden_types() from public, anon, authenticated;
select private.archive_legacy_hidden_types();
