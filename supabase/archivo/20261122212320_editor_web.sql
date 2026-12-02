-- APLICADA en Supabase (versión 20261122212320).
-- Editor de la web desde el panel (pedido del dueño, 22/11/2026).
-- Contenido y estilo de la web pública en dos alcances:
--   'marca'   → lo de Mala Costumbre para todas las fechas (estilo base, logo, preguntas, Instagram, mail).
--   <uuid>    → lo propio de cada fecha (lineup, frase, géneros, textos de VIP, secciones, galería, video, colores propios).
-- Cada alcance tiene un borrador (solo lo ven los dueños) y lo publicado (lo lee la web con web_public).
-- Cada "Publicar" guarda una versión para poder volver atrás.
-- Solo funciones nuevas y tablas nuevas: no cambia ventas, permisos ni datos existentes.

create table if not exists public.web_content (
  scope        text primary key check (scope = 'marca' or scope ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  draft        jsonb,
  published    jsonb,
  draft_at     timestamptz,
  draft_by     uuid,
  published_at timestamptz,
  published_by uuid
);
alter table public.web_content enable row level security;
-- Sin políticas: nadie la lee directo. Los dueños usan owner_web_get; la web, web_public.

create table if not exists public.web_versions (
  id           bigint generated always as identity primary key,
  scope        text not null,
  content      jsonb not null,
  published_at timestamptz not null default now(),
  published_by uuid
);
create index if not exists web_versions_scope on public.web_versions (scope, published_at desc);
alter table public.web_versions enable row level security;

-- Alcance válido: 'marca' o una fecha que existe.
create or replace function private.web_scope_ok(p_scope text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_scope = 'marca'
    or (p_scope ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (select 1 from events where id = p_scope::uuid))
$$;
revoke all on function private.web_scope_ok(text) from public, anon;

create or replace function private.web_guard(p_scope text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not private.is_any_owner() then raise exception 'Solo un dueño puede editar la web.'; end if;
  if not private.web_scope_ok(p_scope) then raise exception 'No encontramos esa fecha.'; end if;
end $$;
revoke all on function private.web_guard(text) from public, anon;

-- Lo que lee la web: lo publicado de la marca y de la fecha (si hay). Pública, sin datos privados.
create or replace function public.web_public(p_event uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'marca', (select published from web_content where scope = 'marca'),
    'fecha', case when p_event is null then null
                  else (select published from web_content where scope = p_event::text) end
  )
$$;
revoke all on function public.web_public(uuid) from public;
grant execute on function public.web_public(uuid) to anon, authenticated;

-- Para el editor: borrador, publicado y las últimas versiones.
create or replace function public.owner_web_get(p_scope text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.web_guard(p_scope);
  return jsonb_build_object(
    'draft',        (select draft from web_content where scope = p_scope),
    'published',    (select published from web_content where scope = p_scope),
    'draft_at',     (select draft_at from web_content where scope = p_scope),
    'published_at', (select published_at from web_content where scope = p_scope),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'at', v.published_at,
               'by', coalesce(nullif(p.name, ''), 'Alguien del equipo')) order by v.published_at desc)
      from (select * from web_versions where scope = p_scope order by published_at desc limit 20) v
      left join profiles p on p.id = v.published_by), '[]'::jsonb)
  );
end $$;
revoke all on function public.owner_web_get(text) from public, anon;
grant execute on function public.owner_web_get(text) to authenticated;

-- Guardar el borrador (no lo ve nadie más que los dueños).
create or replace function public.owner_web_save(p_scope text, p_content jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.web_guard(p_scope);
  if p_content is null or jsonb_typeof(p_content) <> 'object' then raise exception 'El contenido no es válido.'; end if;
  if octet_length(p_content::text) > 200000 then raise exception 'Es demasiado contenido para una sola página.'; end if;
  insert into web_content (scope, draft, draft_at, draft_by) values (p_scope, p_content, now(), auth.uid())
  on conflict (scope) do update set draft = excluded.draft, draft_at = now(), draft_by = auth.uid();
end $$;
revoke all on function public.owner_web_save(text, jsonb) from public, anon;
grant execute on function public.owner_web_save(text, jsonb) to authenticated;

-- Publicar: el borrador pasa a la web y queda una versión guardada.
create or replace function public.owner_web_publish(p_scope text) returns void
language plpgsql security definer set search_path = public as $$
declare v_draft jsonb;
begin
  perform private.web_guard(p_scope);
  select draft into v_draft from web_content where scope = p_scope for update;
  if v_draft is null then raise exception 'No hay cambios para publicar.'; end if;
  update web_content set published = v_draft, published_at = now(), published_by = auth.uid(),
    draft = null, draft_at = null, draft_by = null where scope = p_scope;
  insert into web_versions (scope, content, published_by) values (p_scope, v_draft, auth.uid());
  perform private.audit(case when p_scope = 'marca' then null else p_scope::uuid end,
    'web.publicar', 'web', p_scope, '{}'::jsonb);
end $$;
revoke all on function public.owner_web_publish(text) from public, anon;
grant execute on function public.owner_web_publish(text) to authenticated;

-- Descartar el borrador (vuelve a lo publicado).
create or replace function public.owner_web_discard(p_scope text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.web_guard(p_scope);
  update web_content set draft = null, draft_at = null, draft_by = null where scope = p_scope;
end $$;
revoke all on function public.owner_web_discard(text) from public, anon;
grant execute on function public.owner_web_discard(text) to authenticated;

-- Volver a una versión anterior: la copia al borrador para revisarla y publicarla.
create or replace function public.owner_web_restore(p_version bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v web_versions;
begin
  select * into v from web_versions where id = p_version;
  if v.id is null then raise exception 'No encontramos esa versión.'; end if;
  perform private.web_guard(v.scope);
  insert into web_content (scope, draft, draft_at, draft_by) values (v.scope, v.content, now(), auth.uid())
  on conflict (scope) do update set draft = excluded.draft, draft_at = now(), draft_by = auth.uid();
  return v.content;
end $$;
revoke all on function public.owner_web_restore(bigint) from public, anon;
grant execute on function public.owner_web_restore(bigint) to authenticated;

-- Fotos y videos de la web (logo, fondo, lineup, galería, video). Suben solo dueños; se ven públicamente.
do $do$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('web', 'web', true, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm'])
  on conflict (id) do nothing;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'web_owner_insert') then
    execute $p$create policy web_owner_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'web' and private.is_any_owner())$p$;
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'web_owner_update') then
    execute $p$create policy web_owner_update on storage.objects for update to authenticated
      using (bucket_id = 'web' and private.is_any_owner()) with check (bucket_id = 'web' and private.is_any_owner())$p$;
  end if;
end $do$;
