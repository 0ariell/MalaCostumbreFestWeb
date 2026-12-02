-- APLICADA en Supabase (versión 20261027185556).
-- Analíticas propias de la web: cuánta gente entra, qué páginas mira, hasta dónde baja y dónde hace clic.
-- Sin Google ni cookies de terceros: cada navegador guarda un número al azar (visitante) y cada visita otro (sesión).
-- No se guarda la IP ni el navegador completo. Si la persona ingresó con su cuenta, la visita queda a su nombre.
-- La web solo escribe por track_page_events (con límites); leer es solo para dueños. Sin borrados.

create table public.page_events (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id),
  at timestamptz not null default now(),
  visitor text not null check (visitor ~ '^[A-Za-z0-9-]{8,64}$'),
  session text not null check (session ~ '^[A-Za-z0-9-]{8,64}$'),
  user_id uuid,
  kind text not null check (kind in ('vista', 'clic', 'scroll')),
  path text not null check (length(path) between 1 and 200),
  target text check (length(target) <= 120),
  section text check (length(section) <= 80),
  referrer text check (length(referrer) <= 120),
  source text check (length(source) <= 80),
  device text check (device in ('celular', 'tablet', 'compu'))
);
create index page_events_event_at_idx on public.page_events (event_id, at);
create index page_events_visitor_idx on public.page_events (visitor, at);
create index page_events_user_idx on public.page_events (user_id) where user_id is not null;
alter table public.page_events enable row level security;
create policy page_events_owner_read on public.page_events for select to authenticated
  using ((select private.is_owner(event_id)));
revoke insert, update on public.page_events from anon, authenticated;

-- La web manda lo que pasó en tandas (hasta 40 por vez). Un mismo navegador no puede mandar más de 600 en 10 minutos:
-- lo que pasa de eso se ignora en silencio, así nadie llena la tabla a propósito.
create function public.track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if p_event is null or jsonb_typeof(p_events) is distinct from 'array' then return 0; end if;
  if not exists (select 1 from events where id = p_event) then return 0; end if;
  if p_visitor !~ '^[A-Za-z0-9-]{8,64}$' or p_session !~ '^[A-Za-z0-9-]{8,64}$' then return 0; end if;
  if (select count(*) from (select 1 from page_events where visitor = p_visitor and at > now() - interval '10 minutes' limit 600) x) >= 600 then return 0; end if;
  insert into page_events (event_id, at, visitor, session, user_id, kind, path, target, section, referrer, source, device)
  select p_event,
         now() - make_interval(secs => least(greatest(coalesce((e->>'ago')::numeric, 0), 0), 600) / 1000.0),
         p_visitor, p_session, auth.uid(), e->>'kind', left(coalesce(nullif(e->>'path', ''), '/'), 200),
         nullif(left(e->>'target', 120), ''), nullif(left(e->>'section', 80), ''), nullif(left(e->>'referrer', 120), ''),
         nullif(left(e->>'source', 80), ''), case when p_device in ('celular', 'tablet', 'compu') then p_device end
    from (select e from jsonb_array_elements(p_events) e limit 40) x
   where jsonb_typeof(e) = 'object' and e->>'kind' in ('vista', 'clic', 'scroll');
  get diagnostics v_n = row_count;
  return v_n;
exception when others then return 0; -- Medir nunca rompe la web.
end $$;
revoke all on function public.track_page_events(uuid, text, text, text, jsonb) from public;
grant execute on function public.track_page_events(uuid, text, text, text, jsonb) to anon, authenticated;

-- Resumen para el panel (solo dueños). No cuenta a la gente del equipo (dueños, públicas, puerta, barra),
-- ni los navegadores en los que alguno de ellos ingresó alguna vez (aunque hoy tenga el acceso pausado).
create function public.site_analytics(p_event uuid, p_from timestamptz, p_to timestamptz, p_bucket text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with team as (
    select distinct pe.visitor from page_events pe
      join event_roles r on r.user_id = pe.user_id and r.event_id = p_event and r.role <> 'cliente'
     where pe.event_id = p_event
  ), ev as (
    select pe.* from page_events pe
     where pe.event_id = p_event and (p_from is null or pe.at >= p_from) and (p_to is null or pe.at < p_to)
       and not exists (select 1 from team t where t.visitor = pe.visitor)
  ), first_view as (
    -- De dónde llegó cada visita: la primera página que vio en esa sesión.
    select distinct on (session) session, visitor, device, source, referrer, path from ev where kind = 'vista' order by session, at
  ), buyers as (
    select count(*) n, count(distinct coalesce(buyer_id::text, buyer_dni)) people from orders
     where event_id = p_event and status = 'pagada' and (p_from is null or paid_at >= p_from) and (p_to is null or paid_at < p_to)
  )
  select jsonb_build_object(
    'visitantes', (select count(distinct visitor) from ev),
    'sesiones', (select count(distinct session) from ev),
    'vistas', (select count(*) from ev where kind = 'vista'),
    'clics', (select count(*) from ev where kind = 'clic'),
    'con_cuenta', (select count(distinct user_id) from ev where user_id is not null),
    'en_vivo', (select count(distinct visitor) from page_events pe where pe.event_id = p_event and pe.at > now() - interval '5 minutes'
                  and not exists (select 1 from team t where t.visitor = pe.visitor)),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('t', t, 'visitantes', v, 'vistas', n) order by t) from (
        select private.bucket_of(at, p_bucket) t, count(distinct visitor) v, count(*) filter (where kind = 'vista') n
          from ev group by 1) x), '[]'::jsonb),
    'paginas', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'vistas', n, 'visitantes', v) order by n desc, path) from (
        select path, count(*) n, count(distinct visitor) v from ev where kind = 'vista' group by 1 order by 2 desc limit 30) x), '[]'::jsonb),
    'clics_top', coalesce((select jsonb_agg(jsonb_build_object('target', target, 'section', section, 'path', path, 'clics', n, 'visitantes', v) order by n desc, target) from (
        select coalesce(target, 'Sin nombre') target, section, path, count(*) n, count(distinct visitor) v from ev where kind = 'clic'
         group by 1, 2, 3 order by 4 desc limit 60) x), '[]'::jsonb),
    'scroll', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'hasta', hasta, 'visitantes', v) order by path, hasta) from (
        select path, target::int hasta, count(distinct visitor) v from ev where kind = 'scroll' and target in ('25', '50', '75', '100')
         group by 1, 2) x), '[]'::jsonb),
    'fuentes', coalesce((select jsonb_agg(jsonb_build_object('fuente', f, 'visitas', n) order by n desc, f) from (
        select coalesce(source, referrer, 'Directo') f, count(*) n from first_view group by 1 order by 2 desc limit 20) x), '[]'::jsonb),
    'entradas', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'visitas', n) order by n desc, path) from (
        select path, count(*) n from first_view group by 1 order by 2 desc limit 10) x), '[]'::jsonb),
    'dispositivos', coalesce((select jsonb_object_agg(coalesce(device, 'otro'), n) from (
        select device, count(distinct visitor) n from first_view group by 1) x), '{}'::jsonb),
    'embudo', jsonb_build_object(
      'entraron', (select count(distinct visitor) from ev),
      'eligieron', (select count(distinct visitor) from ev where kind = 'clic' and (target ilike 'Agregar%' or target ilike 'Reservar%')),
      'checkout', (select count(distinct visitor) from ev where kind = 'vista' and path like '/checkout%'),
      'compras', (select n from buyers),
      'compradores', (select people from buyers))
  ) into v_out;
  return v_out;
end $$;
revoke all on function public.site_analytics(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.site_analytics(uuid, timestamptz, timestamptz, text) to authenticated;
