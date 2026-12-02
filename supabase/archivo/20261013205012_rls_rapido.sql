-- APLICADA en Supabase el 13/10/2026 (versión 20261013205012) · políticas que se evalúan una vez por consulta.
-- Políticas de seguridad que se evalúan una vez por consulta (plan 13 · A.8.12).
-- Antes: private.is_owner(event_id) se llamaba UNA VEZ POR FILA (función con argumento de columna:
-- Postgres no puede cachearla). Con miles de entradas, órdenes e ingresos, cada lectura del dueño
-- hacía miles de consultas internas. Ahora: "event_id in (mis eventos como dueño)" se calcula una vez.
-- Mismo resultado (las pruebas de RLS de siempre siguen pasando); solo cambia el costo.
create or replace function private.my_owned_events() returns setof uuid
language sql stable security definer set search_path = public as $$
  select event_id from event_roles where user_id = (select auth.uid()) and role = 'owner' and active;
$$;
revoke execute on function private.my_owned_events() from public, anon;
grant execute on function private.my_owned_events() to authenticated;

alter policy "owner: auditoría" on audit_log using (event_id in (select private.my_owned_events()));
alter policy "owner: barra" on bar_sales using (event_id in (select private.my_owned_events()) or by = (select auth.uid()));
alter policy "owner: blacklist" on blacklist using (event_id in (select private.my_owned_events()));
alter policy "caja visible" on cash_ledger using (event_id in (select private.my_owned_events())
  or promoter_id in (select private.visible_promoters(cash_ledger.event_id)) or organizer_id = (select auth.uid()));
alter policy "owner: checkins" on checkins using (event_id in (select private.my_owned_events()));
alter policy "owner: cupones" on coupons using (event_id in (select private.my_owned_events()) or promoter_id = (select auth.uid()));
alter policy "mis roles" on event_roles using (user_id = (select auth.uid()) or event_id in (select private.my_owned_events()) or parent_id = (select auth.uid()));
alter policy "eventos visibles" on events using (status <> 'borrador' or id in (select private.my_owned_events()));
alter policy "listas visibles" on guest_list using (event_id in (select private.my_owned_events())
  or promoter_id in (select private.visible_promoters(guest_list.event_id)));
alter policy "ordenes visibles" on orders using (buyer_id = (select auth.uid()) or event_id in (select private.my_owned_events())
  or promoter_id in (select private.visible_promoters(orders.event_id)));
alter policy "mis entradas" on tickets using (owner_id = (select auth.uid()) or event_id in (select private.my_owned_events()));
alter policy "owner: wallet txns" on wallet_txns using (exists (select 1 from wallets w where w.id = wallet_txns.wallet_id and w.event_id in (select private.my_owned_events())));
alter policy "mis billeteras" on wallets using (event_id in (select private.my_owned_events())
  or exists (select 1 from tickets t where t.wallet_id = wallets.id and t.owner_id = (select auth.uid())));
