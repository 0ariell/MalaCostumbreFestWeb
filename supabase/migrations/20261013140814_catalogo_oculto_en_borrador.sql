-- =============================================================================
-- APLICADA en Supabase el 13/10/2026 (versión 20261013140814) · Precios ocultos hasta publicar
--
-- Antes: tipos de entrada, tandas y carta eran visibles para cualquiera aunque el
-- evento estuviera en borrador (cualquiera podía ver los precios antes de tiempo
-- llamando a la API). Ahora: el público los ve recién cuando el evento sale de
-- borrador; el equipo del evento (owner, organizadores, públicas, puerta, barra)
-- los ve siempre, para poder preparar todo y vender en efectivo antes de abrir la web.
-- =============================================================================

create or replace function private.catalog_visible(p_event uuid)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from events e where e.id = p_event and e.status <> 'borrador')
      or exists (select 1 from event_roles r
                 where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role <> 'cliente');
$$;
revoke execute on function private.catalog_visible(uuid) from public;
grant execute on function private.catalog_visible(uuid) to anon, authenticated;

alter policy "tipos visibles" on ticket_types to anon, authenticated using ((select private.catalog_visible(event_id)));
alter policy "tandas visibles" on batches to anon, authenticated using (
  exists (select 1 from ticket_types t where t.id = ticket_type_id and (select private.catalog_visible(t.event_id))));
alter policy "carta visible" on bar_products to anon, authenticated using ((select private.catalog_visible(event_id)));
