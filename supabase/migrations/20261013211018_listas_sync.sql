-- APLICADA en Supabase el 13/10/2026 (versión 20261013211018).
-- Sincronización: la cantidad de invitados cuenta solo los activos (los sacados quedan con removed_at).
create or replace function public.sync_markers(p_event uuid) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select case when exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role <> 'cliente')
  then jsonb_build_object(
    'events',            (select concat(max(updated_at), '|', count(*)) from events where id = p_event),
    'ticket_types',      (select concat(max(updated_at), '|', count(*)) from ticket_types where event_id = p_event),
    'batches',           (select concat(max(b.updated_at), '|', count(*)) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'promoters',         (select concat(max(updated_at), '|', count(*)) from promoters where event_id = p_event),
    'orders',            (select concat(max(updated_at), '|', count(*)) from orders where event_id = p_event),
    'tickets',           (select concat(max(updated_at), '|', count(*)) from tickets where event_id = p_event),
    'wallets',           (select concat(max(updated_at), '|', count(*)) from wallets where event_id = p_event),
    'wallet_txns',       (select concat(max(x.updated_at), '|', count(*)) from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',        (select concat(max(updated_at), '|', count(*) filter (where removed_at is null)) from guest_list where event_id = p_event),
    'checkins',          (select concat(max(updated_at), '|', count(*)) from checkins where event_id = p_event),
    'cash_ledger',       (select concat(max(updated_at), '|', count(*)) from cash_ledger where event_id = p_event),
    'bar_products',      (select concat(max(updated_at), '|', count(*)) from bar_products where event_id = p_event),
    'bar_sales',         (select concat(max(updated_at), '|', count(*)) from bar_sales where event_id = p_event),
    'commission_rules',  (select concat(max(updated_at), '|', count(*)) from commission_rules where event_id = p_event),
    'coupons',           (select concat(max(updated_at), '|', count(*)) from coupons where event_id = p_event),
    'event_roles',       (select concat(max(updated_at), '|', count(*)) from event_roles where event_id = p_event),
    'event_invitations', (select concat(max(updated_at), '|', count(*)) from event_invitations where event_id = p_event),
    'blacklist',         (select concat(max(updated_at), '|', count(*)) from blacklist where event_id = p_event),
    'profiles',          (select concat(max(updated_at), '|', count(*)) from profiles),
    'audit_log',         (select concat(max(id), '|', count(*)) from audit_log where event_id = p_event))
  end;
$$;
