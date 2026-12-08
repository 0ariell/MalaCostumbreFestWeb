-- F6.1 · Link por nombre: /e/<nombre> (por ejemplo /e/mala-costumbre-en-sucht), además de /fecha/27-11 y el id.
-- public_home acepta también el nombre de la fecha pasado a link (sin tildes, minúsculas, guiones) y lo devuelve como
-- `name_slug` en cada fecha. Si dos fechas a la venta se llaman igual, gana la más próxima (como con /fecha/).
-- Sigue siendo SECURITY DEFINER de solo lectura y devuelve lo mismo que antes más `name_slug` (nada nuevo privado).
--
-- Volver atrás: volver a crear public.public_home(text) como está en 00000000000000_baseline.sql (sin name_slug).

create or replace function private.link_slug(p text) returns text
  language sql immutable set search_path to '' as $$
  select trim(both '-' from lower(regexp_replace(
    translate(coalesce(p, ''), 'ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑáàäâéèëêíìïîóòöôúùüûñ', 'AAAAEEEEIIIIOOOOUUUUNaaaaeeeeiiiioooouuuun'),
    '[^a-zA-Z0-9]+', '-', 'g')))
$$;
revoke all on function private.link_slug(text) from public;

create or replace function public.public_home(p_fecha text default null::text) returns jsonb
    language sql stable security definer
    set search_path to ''
    as $$
  with eligible as (
    select e.id, e.name, e.starts_at, e.venue, e.status, private.public_wait_until(e.settings) as wait_until,
      private.event_end(e.starts_at, e.ends_at) as ends_at,
      to_char((e.starts_at at time zone 'America/Argentina/Buenos_Aires') - interval '8 hours', 'DD-MM') as slug,
      private.link_slug(e.name) as name_slug,
      jsonb_build_object('cover', e.settings->>'cover',
        'site_gate_enabled', e.settings->'site_gate_enabled',
        'site_gate_until', e.settings->'site_gate_until') as settings
    from public.events e
    where not e.is_sandbox
      and e.status in ('en_venta', 'pausada', 'agotado')
      and (e.settings->>'web_hidden') is distinct from 'true'
      and private.event_end(e.starts_at, e.ends_at) > now()
  ), chosen as (
    select *
    from eligible
    where nullif(trim(p_fecha), '') is null
       or lower(trim(p_fecha)) in (id::text, slug)
       or (name_slug <> '' and lower(trim(p_fecha)) = name_slug)
    order by starts_at, id
    limit 1
  )
  select jsonb_build_object(
    'brand', (select published from public.web_content where scope = 'marca'),
    'event', (select case when wait_until > now() then jsonb_build_object(
      'id', id, 'starts_at', starts_at, 'ends_at', ends_at, 'status', status,
      'settings', jsonb_build_object('site_gate_enabled', true, 'site_gate_until', wait_until))
      else to_jsonb(chosen) - 'wait_until' end from chosen),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'starts_at', starts_at, 'ends_at', ends_at,
      'venue', venue, 'status', status, 'slug', slug, 'name_slug', name_slug, 'cover', settings->>'cover'
    ) order by starts_at, id) from eligible
      where wait_until is null or wait_until <= now()), '[]'::jsonb),
    'server_now', now()
  )
$$;
revoke all on function public.public_home(text) from public;
grant execute on function public.public_home(text) to anon, authenticated, service_role;
