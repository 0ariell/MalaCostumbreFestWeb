-- APLICADA en Supabase el 14/10/2026 (versión 20261014014741) · botón de arrepentimiento.
-- Botón de arrepentimiento (plan 13 · A.1.7). Ley 24.240 art. 34 y Disp. 954/2025.
-- Cualquiera, sin cuenta, deja el pedido y recibe en pantalla un código de trámite con fecha y hora:
-- eso es la constancia. No depende del mail del proyecto. Los dueños lo ven en Panel → Compradores,
-- devuelven desde la compra (flujo de reembolso existente) y lo marcan resuelto.
-- La respuesta nunca dice si esa persona compró o no (no se filtran datos de terceros).
create table if not exists public.regret_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  event_id uuid not null references public.events(id),
  name text not null,
  dni text not null,
  email text not null,
  order_ref text,
  order_id uuid references public.orders(id),
  in_term boolean not null default true,
  status text not null default 'pendiente' check (status in ('pendiente', 'resuelto', 'rechazado')),
  note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid
);
create index if not exists regret_requests_event on public.regret_requests (event_id, created_at desc);
alter table public.regret_requests enable row level security;

create policy regret_owner_read on public.regret_requests for select to authenticated
  using (event_id in (select private.my_owned_events()));

create or replace function public.regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_dni text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_ref text := nullif(left(btrim(coalesce(p_order, '')), 80), '');
  v_order orders;
  v_starts timestamptz;
  v_code text;
  v_in_term boolean := true;
begin
  select starts_at into v_starts from events where id = p_event;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  if length(v_name) < 3 or length(v_name) > 120 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' or length(v_email) > 200 then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  -- Límite anti-abuso: 3 pedidos por mail o DNI por día.
  if (select count(*) from regret_requests where event_id = p_event and (email = v_email or dni = v_dni) and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Ya recibimos tu pedido. Si necesitás otro, probá mañana.' using errcode = '54000';
  end if;
  -- La compra más reciente pagada online con ese mail y DNI (si el número de compra coincide, esa).
  select o.* into v_order from orders o
   where o.event_id = p_event and o.status = 'pagada' and lower(o.buyer_email) = v_email
     and regexp_replace(coalesce(o.buyer_dni, ''), '[^0-9]', '', 'g') = v_dni
   order by (v_ref is not null and o.id::text ilike v_ref || '%') desc, o.created_at desc limit 1;
  -- Plazo legal: 10 días corridos desde la compra y al menos 24 h antes de la fiesta.
  if v_order.id is not null then
    v_in_term := coalesce(v_order.paid_at, v_order.created_at) > now() - interval '10 days' and v_starts - interval '24 hours' > now();
  else
    v_in_term := v_starts - interval '24 hours' > now();
  end if;
  loop
    v_code := 'ARR-' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
    exit when not exists (select 1 from regret_requests where code = v_code);
  end loop;
  insert into regret_requests (code, event_id, name, dni, email, order_ref, order_id, in_term)
  values (v_code, p_event, v_name, v_dni, v_email, v_ref, v_order.id, v_in_term);
  perform private.audit(p_event, 'arrepentimiento.pedido', 'regret', v_code, jsonb_build_object('compra', v_order.id));
  return jsonb_build_object('code', v_code, 'at', now());
end $$;
revoke execute on function public.regret_request(uuid, text, text, text, text) from public;
grant execute on function public.regret_request(uuid, text, text, text, text) to anon, authenticated;

create or replace function public.regret_resolve(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_ev uuid;
begin
  if p_status not in ('resuelto', 'rechazado', 'pendiente') then raise exception 'Estado inválido.' using errcode = '22023'; end if;
  select event_id into v_ev from regret_requests where id = p_id;
  if v_ev is null or v_ev not in (select private.my_owned_events()) then raise exception 'Solo un dueño puede resolverlo.' using errcode = '42501'; end if;
  update regret_requests set status = p_status, note = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
    resolved_at = case when p_status = 'pendiente' then null else now() end,
    resolved_by = case when p_status = 'pendiente' then null else auth.uid() end
   where id = p_id;
  perform private.audit(v_ev, 'arrepentimiento.' || p_status, 'regret', p_id::text, '{}'::jsonb);
end $$;
revoke execute on function public.regret_resolve(uuid, text, text) from public, anon;
grant execute on function public.regret_resolve(uuid, text, text) to authenticated;
