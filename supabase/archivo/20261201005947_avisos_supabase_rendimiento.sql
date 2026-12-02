-- Avisos de Supabase (plan de escalado F2.4 y parte de F2.5). No cambia datos ni permisos de nadie.
-- 1. Tres políticas evaluaban auth.uid() fila por fila: ahora una vez por consulta ((select auth.uid())). Mismo resultado.
-- 2. Cuatro funciones sin search_path fijo: se fija a pg_catalog, public (solo usan funciones del sistema o nombres calificados).
-- 3. Índices para claves foráneas que se consultan por fecha o persona.
-- Volver atrás: las políticas anteriores eran iguales con auth.uid() sin select; los índices se pueden borrar con drop index.

alter policy benefits_read on public.benefits using (
  (event_id in (select private.my_owned_events()))
  or (id in (select bl.benefit_id from public.benefit_links bl where bl.claimed_by = (select auth.uid()))));
alter policy benefit_links_read on public.benefit_links using (
  (event_id in (select private.my_owned_events())) or (claimed_by = (select auth.uid())));
alter policy payouts_read on public.promoter_payouts using (
  (event_id in (select private.my_owned_events())) or (promoter_id = (select auth.uid())));

alter function private.bucket_of(timestamptz, text) set search_path = pg_catalog, public;
alter function private.client_event() set search_path = pg_catalog, public;
alter function private.dni_of_cuil(text) set search_path = pg_catalog, public;
alter function private.incoming_transfer_from(public.mp_payments) set search_path = pg_catalog, public;

create index if not exists bar_stock_counts_event_idx on public.bar_stock_counts (event_id);
create index if not exists bar_withdrawals_event_idx on public.bar_withdrawals (event_id);
create index if not exists bar_shifts_user_idx on public.bar_shifts (user_id);
create index if not exists benefits_event_idx on public.benefits (event_id);
create index if not exists benefit_links_event_idx on public.benefit_links (event_id);
create index if not exists benefit_links_order_idx on public.benefit_links (order_id);
create index if not exists event_reminders_event_idx on public.event_reminders (event_id);
create index if not exists guest_access_user_idx on public.guest_access (user_id);
create index if not exists promoter_payouts_promoter_idx on public.promoter_payouts (promoter_id);
create index if not exists push_outbox_event_idx on public.push_outbox (event_id);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
create index if not exists regret_requests_order_idx on public.regret_requests (order_id);
create index if not exists sandbox_accounts_event_idx on public.sandbox_accounts (event_id);
