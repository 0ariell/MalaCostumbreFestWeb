-- F6.2 · La "fecha principal" la decide la base, no el código.
-- Hasta ahora la web, el panel y el buzón de mails tenían fijo el id de Sucht (cancelada y oculta): el panel arrancaba
-- en ella, no dejaba borrarla ("es la fiesta principal") y los mails recibidos quedaban anotados en esa fecha.
-- public.principal_event() devuelve, en este orden:
--   1. la próxima fecha a la venta en la web (la misma que abre la portada sin fecha: public_home);
--   2. si no hay, la última que se mostró en la web (no oculta, no borrador);
--   3. si no hay ninguna pública, la fecha real más reciente (solo pasa sin fechas públicas: base nueva).
-- Nunca la fiesta de prueba ni una fecha borrada con ventas. Solo devuelve un id (sin datos de la fecha) y, salvo el
-- caso 3, de fechas que la web ya muestra: lo puede llamar cualquiera, como public_home.
--
-- Volver atrás: drop function public.principal_event(); (y volver a la web anterior, que tenía el id fijo).

create function public.principal_event() returns uuid
  language sql stable security definer
  set search_path to ''
  as $$
  select coalesce(
    (select e.id from public.events e
      where not e.is_sandbox and not private.is_retired(e.id)
        and e.status in ('en_venta', 'pausada', 'agotado')
        and (e.settings->>'web_hidden') is distinct from 'true'
        and private.event_end(e.starts_at, e.ends_at) > now()
      order by e.starts_at, e.id limit 1),
    (select e.id from public.events e
      where not e.is_sandbox and not private.is_retired(e.id) and e.status <> 'borrador'
        and (e.settings->>'web_hidden') is distinct from 'true'
      order by e.starts_at desc, e.id limit 1),
    (select e.id from public.events e
      where not e.is_sandbox and not private.is_retired(e.id)
      order by e.starts_at desc, e.id limit 1)
  )
$$;
revoke all on function public.principal_event() from public;
grant execute on function public.principal_event() to anon, authenticated, service_role;
