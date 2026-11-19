-- APLICADA en Supabase (versión 20261119180524).
-- Avisos al celular para los dueños (pedido del dueño, 19/11/2026): una notificación por cada entrada o QR entregado
-- (ventas, mesas, entradas comunes, QR gratis y regalos), de cualquier fecha real.
--  · push_subscriptions: los celulares de cada dueño que activaron los avisos (solo se manejan por funciones).
--  · push_outbox: la cola de avisos. Un aviso por compra (order_id único): nunca llega dos veces.
--  · private.push_keys: la clave para firmar los avisos (VAPID). La genera la función enviar-avisos la primera vez;
--    solo el servidor la puede leer.
--  · Disparador en orders: cuando una compra queda pagada, encola el aviso y llama a la función. Si algo falla,
--    la compra sigue igual (el aviso nunca frena una venta).
--  · Cada minuto, si quedó algo sin enviar, se vuelve a intentar (como los mails).
-- Solo agrega; no toca datos existentes.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  disabled_at timestamptz,
  failures int not null default 0
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create table public.push_outbox (
  id bigint generated always as identity primary key,
  event_id uuid references public.events(id),
  order_id uuid unique references public.orders(id),
  only_user uuid references public.profiles(id),
  title text,
  body text,
  url text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  error text
);
create index push_outbox_pending on public.push_outbox (created_at) where sent_at is null;
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;

create table private.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
revoke all on private.push_keys from public, anon, authenticated;

-- ─── Para el panel (dueños) ──────────────────────────────────────────────────
create or replace function public.push_public_key() returns text
language sql stable security definer set search_path = public as $$
  select public_key from private.push_keys where id = 1 and private.is_any_owner()
$$;
revoke all on function public.push_public_key() from public, anon;
grant execute on function public.push_public_key() to authenticated;

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_any_owner() then raise exception 'Solo los dueños reciben avisos.' using errcode = '42501'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or length(p_endpoint) > 1000 or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Datos del celular inválidos.' using errcode = '22023';
  end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, disabled_at = null, failures = 0;
end $$;
revoke all on function public.push_subscribe(text, text, text, text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text) to authenticated;

create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  update push_subscriptions set disabled_at = now() where endpoint = p_endpoint and user_id = auth.uid() and disabled_at is null
$$;
revoke all on function public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_unsubscribe(text) to authenticated;

-- "Mandarme uno de prueba": solo a mis celulares.
create or replace function public.push_test() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_any_owner() then raise exception 'Solo los dueños reciben avisos.' using errcode = '42501'; end if;
  if not exists (select 1 from push_subscriptions where user_id = auth.uid() and disabled_at is null) then
    raise exception 'Primero activá los avisos en este celular.' using errcode = '22023';
  end if;
  insert into push_outbox (only_user, title, body, url) values (auth.uid(), 'Aviso de prueba', 'Así te va a llegar cada entrada vendida o QR entregado.', '/panel/ventas');
  perform private.push_kick();
end $$;
revoke all on function public.push_test() from public, anon;
grant execute on function public.push_test() to authenticated;

-- ─── Disparo ─────────────────────────────────────────────────────────────────
-- Llama a la función enviar-avisos (misma dirección base y misma firma que la de mails).
create or replace function private.push_kick() returns void
language plpgsql security definer set search_path = public as $$
declare v_url text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return; end if;
  select replace(function_url, '/enviar-mails', '/enviar-avisos') into v_url from private.mail_state where id = 1;
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || private.mail_worker_token()),
    timeout_milliseconds := 30000);
exception when others then null;
end $$;
revoke all on function private.push_kick() from public, anon, authenticated;

create or replace function private.push_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from push_outbox where sent_at is null and attempts < 5 and created_at > now() - interval '1 day') then
    perform private.push_kick();
  end if;
end $$;
revoke all on function private.push_tick() from public, anon, authenticated;

-- Cada compra pagada (también gratis y regalos) de una fecha real: un aviso. Nunca frena la compra.
create or replace function private.push_on_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.status = 'pagada' and (tg_op = 'INSERT' or old.status is distinct from 'pagada') and not private.is_sandbox(new.event_id) then
      insert into push_outbox (event_id, order_id, url) values (new.event_id, new.id, '/panel/ventas')
      on conflict (order_id) do nothing;
      if found then perform private.push_kick(); end if;
    end if;
  exception when others then null;
  end;
  return null;
end $$;
revoke all on function private.push_on_order() from public, anon, authenticated;
create or replace trigger orders_push_aviso after insert or update of status on public.orders
  for each row execute function private.push_on_order();

-- ─── Para la función enviar-avisos (solo el servidor) ────────────────────────
create or replace function public.push_keys_get() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('public_key', public_key, 'private_key', private_key) from private.push_keys where id = 1
$$;
revoke all on function public.push_keys_get() from public, anon, authenticated;
grant execute on function public.push_keys_get() to service_role;

-- Guarda la clave solo si todavía no hay una (la primera vez); devuelve la que quedó.
create or replace function public.push_keys_init(p_public text, p_private text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  insert into private.push_keys (id, public_key, private_key) values (1, p_public, p_private) on conflict (id) do nothing;
  return public.push_keys_get();
end $$;
revoke all on function public.push_keys_init(text, text) from public, anon, authenticated;
grant execute on function public.push_keys_init(text, text) to service_role;

-- Lo pendiente, con el texto armado y a qué celulares va (los dueños activos de esa fecha, o uno solo en la prueba).
create or replace function public.push_worker_batch() returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select q.id,
      coalesce(q.title, case
        when o.pay_method = 'beneficio' then 'Regalo entregado'
        when o.total <= 0 then 'QR gratis entregado'
        else 'Venta · $' || replace(to_char(o.total, 'FM999,999,999'), ',', '.') end) as title,
      coalesce(q.body, concat_ws(' · ',
        (select string_agg(i.quantity || '× ' || btrim(t.name), ', ' order by t.sort_order) from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = o.id),
        nullif(btrim(o.buyer_name), ''),
        (select 'pública ' || split_part(p.name, ' ', 1) from profiles p where p.id = o.promoter_id),
        e.venue || ' ' || to_char(e.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM'))) as body,
      coalesce(q.url, '/panel/ventas') as url,
      'mc-' || coalesce(q.order_id::text, q.id::text) as tag,
      (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
         from push_subscriptions s
        where s.disabled_at is null
          and (case when q.only_user is not null then s.user_id = q.only_user
                    else exists (select 1 from event_roles r where r.event_id = q.event_id and r.user_id = s.user_id and r.role = 'owner' and r.active) end)
      ) as subs
    from push_outbox q
    left join orders o on o.id = q.order_id
    left join events e on e.id = coalesce(q.event_id, o.event_id)
   where q.sent_at is null and q.attempts < 5 and q.created_at > now() - interval '1 day'
   order by q.id
   limit 50
  ) x
$$;
revoke all on function public.push_worker_batch() from public, anon, authenticated;
grant execute on function public.push_worker_batch() to service_role;

create or replace function public.push_worker_done(p_id bigint, p_ok boolean, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update push_outbox set attempts = attempts + 1, sent_at = case when p_ok then now() end, error = left(p_error, 300) where id = p_id
$$;
revoke all on function public.push_worker_done(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.push_worker_done(bigint, boolean, text) to service_role;

-- Resultado por celular: uno que ya no existe (lo desinstalaron o revocaron el permiso) se apaga, no se borra.
create or replace function public.push_sub_result(p_endpoint text, p_ok boolean, p_gone boolean default false) returns void
language sql security definer set search_path = public as $$
  update push_subscriptions set
    last_ok_at = case when p_ok then now() else last_ok_at end,
    failures = case when p_ok then 0 else failures + 1 end,
    disabled_at = case when p_gone or (not p_ok and failures >= 9) then now() else disabled_at end
  where endpoint = p_endpoint
$$;
revoke all on function public.push_sub_result(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.push_sub_result(text, boolean, boolean) to service_role;

-- Reintento cada minuto (solo llama a la función si quedó algo pendiente).
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('enviar-avisos', '* * * * *', 'select private.push_tick()');
  end if;
end $do$;
