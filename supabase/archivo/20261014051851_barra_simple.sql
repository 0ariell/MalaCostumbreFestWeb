-- APLICADA en Supabase el 14/10/2026 (versión 20261014051851) · plan 14 N4 barra simple.
-- Plan 14 · N4: barra simple. Tocar productos → Efectivo o Transferencia → listo. Con QR: usar saldo
-- (consumición, como descuento) y beneficios de producto o descuento. Deshacer el último, resumen y
-- cierre de caja por barra. Funciona sin señal (la hora real de la venta viaja con ella).
-- En extra_method, 'qr_mp' = pago digital (transferencia o QR): se muestra como "Transferencia".
-- Sin borrados.

alter table public.bar_sales
  add column if not exists discount int not null default 0,
  add column if not exists perk_link uuid references public.benefit_links(id),
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid;
alter table public.benefit_links
  add column if not exists used_at timestamptz,
  add column if not exists used_sale uuid;

create table if not exists public.bar_closings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  station text not null,
  system_cash int not null,
  counted_cash int not null check (counted_cash >= 0),
  note text,
  at timestamptz not null default now(),
  by uuid not null default auth.uid()
);
alter table public.bar_closings enable row level security;
create policy bar_closings_read on public.bar_closings for select to authenticated
  using (event_id in (select private.my_owned_events()) or private.has_role(event_id, 'barra'));

-- Beneficios de barra activos (canjeados y sin usar) del dueño de la entrada escaneada.
create or replace function private.ticket_perks(p_ticket uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('link_id', l.id, 'kind', b.kind, 'title', b.title, 'product_id', b.product_id,
    'product_name', bp.name, 'quantity', b.quantity, 'pct', b.pct, 'amount', b.amount, 'category', b.category) order by l.claimed_at), '[]'::jsonb)
    from tickets t join benefit_links l on l.claimed_by = t.owner_id and l.event_id = t.event_id
    join benefits b on b.id = l.benefit_id left join bar_products bp on bp.id = b.product_id
   where t.id = p_ticket and t.owner_id is not null and b.kind in ('producto', 'descuento')
     and l.redeemed_at is not null and l.used_at is null and not l.revoked;
$$;

create or replace function public.bar_lookup_v2(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb;
begin
  v := public.bar_lookup(p_token);
  if not (v->>'ok')::boolean then return v; end if;
  return v || jsonb_build_object('perks', private.ticket_perks((v->>'ticket_id')::uuid));
end $$;
revoke execute on function public.bar_lookup_v2(text) from public, anon;
grant execute on function public.bar_lookup_v2(text) to authenticated;

-- Venta de barra. p_ref: no cobra dos veces. p_at: hora real si se registró sin señal.
-- p_perk: beneficio de producto (ese producto sale gratis, hasta la cantidad) o de descuento (% o $).
-- p_wallet: saldo de la entrada; se usa primero y el resto se paga con p_method.
create or replace function public.bar_charge_v2(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid,
  p_perk uuid default null, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_total int; v_disc int := 0; v_net int; v_bal int := 0; v_from int := 0; v_sale uuid; v_prev bar_sales;
        v_l benefit_links; v_b benefits; v_n int;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_prev from bar_sales where client_ref = p_ref;
  if found then
    return jsonb_build_object('sale_id', v_prev.id, 'total', v_prev.total, 'discount', v_prev.discount, 'from_wallet', v_prev.from_wallet,
      'extra', v_prev.paid_extra, 'balance', (select balance from wallets where id = v_prev.wallet_id), 'repetido', true);
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or exists (select 1 from jsonb_array_elements(p_items) i where coalesce((i->>'quantity')::int, 0) < 1 or (i->>'quantity')::int > 50) then
    raise exception 'Pedido inválido' using errcode = '22023';
  end if;
  if p_method not in ('efectivo', 'qr_mp') then raise exception 'Medio de pago inválido' using errcode = '22023'; end if;
  select sum(p.price * (i->>'quantity')::int), count(*) into v_total, v_n
    from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event;
  if v_total is null or v_n <> jsonb_array_length(p_items) then raise exception 'Hay un producto que no está en la carta' using errcode = '22023'; end if;

  if p_perk is not null then
    select * into v_l from benefit_links where id = p_perk and event_id = p_event for update;
    select * into v_b from benefits where id = v_l.benefit_id;
    if v_l.id is null or v_l.revoked or v_l.redeemed_at is null or v_l.used_at is not null or v_b.kind not in ('producto', 'descuento') then
      raise exception 'Ese beneficio ya se usó o no es válido.' using errcode = '22023';
    end if;
    if v_b.kind = 'producto' then
      select coalesce(sum(p.price * least((i->>'quantity')::int, v_b.quantity)), 0) into v_disc
        from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid where p.id = v_b.product_id;
      if v_disc = 0 then raise exception 'Agregá % al pedido para usar el beneficio.', (select name from bar_products where id = v_b.product_id) using errcode = '22023'; end if;
    else
      select coalesce(sum(p.price * (i->>'quantity')::int), 0) into v_disc
        from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid
       where v_b.category is null or p.category = v_b.category;
      v_disc := least(v_disc, case when coalesce(v_b.pct, 0) > 0 then round(v_disc * v_b.pct / 100.0)::int else coalesce(v_b.amount, 0) end);
    end if;
  end if;
  v_net := greatest(v_total - v_disc, 0);

  if p_wallet is not null and v_net > 0 then
    select balance into v_bal from wallets where id = p_wallet and event_id = p_event for update;
    if not found then raise exception 'Saldo inexistente' using errcode = '22023'; end if;
    v_from := least(coalesce(v_bal, 0), v_net);
    update wallets set balance = balance - v_from where id = p_wallet;
  end if;
  insert into bar_sales (event_id, station, items, total, discount, perk_link, from_wallet, wallet_id, paid_extra, extra_method, by, client_ref, at)
  values (p_event, p_station, p_items, v_total, v_disc, p_perk, v_from, p_wallet, v_net - v_from,
          case when v_net > v_from then p_method end, auth.uid(), p_ref, least(coalesce(p_at, now()), now()))
  returning id into v_sale;
  if v_from > 0 then
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (p_wallet, -v_from, 'consumo', v_sale, auth.uid());
  end if;
  if p_perk is not null then update benefit_links set used_at = now(), used_sale = v_sale where id = p_perk; end if;
  return jsonb_build_object('sale_id', v_sale, 'total', v_total, 'discount', v_disc, 'from_wallet', v_from, 'extra', v_net - v_from,
                            'balance', case when p_wallet is not null then v_bal - v_from end);
end $$;
revoke execute on function public.bar_charge_v2(uuid, uuid, jsonb, text, text, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.bar_charge_v2(uuid, uuid, jsonb, text, text, uuid, uuid, timestamptz) to authenticated;

-- Deshacer: quien la cargó (en los 5 minutos siguientes) o un dueño. Devuelve el saldo y el beneficio.
create or replace function public.bar_void(p_ref uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_s bar_sales;
begin
  select * into v_s from bar_sales where client_ref = p_ref for update;
  if not found then return; end if;   -- nunca llegó: no hay nada que deshacer
  if v_s.voided_at is not null then return; end if;
  if not (private.is_owner(v_s.event_id) or (v_s."by" = auth.uid() and v_s.at > now() - interval '5 minutes')) then
    raise exception 'Solo se puede deshacer en los 5 minutos siguientes (o un dueño).' using errcode = '42501';
  end if;
  update bar_sales set voided_at = now(), voided_by = auth.uid() where id = v_s.id;
  if v_s.from_wallet > 0 then
    update wallets set balance = balance + v_s.from_wallet where id = v_s.wallet_id;
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (v_s.wallet_id, v_s.from_wallet, 'ajuste', v_s.id, auth.uid());
  end if;
  if v_s.perk_link is not null then update benefit_links set used_at = null, used_sale = null where id = v_s.perk_link; end if;
end $$;
revoke execute on function public.bar_void(uuid) from public, anon;
grant execute on function public.bar_void(uuid) to authenticated;

-- Resumen de la barra (dueños): por medio, por barra, por producto y por hora. Sin las deshechas.
create or replace function public.bar_summary(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with s as (select * from bar_sales where event_id = p_event and voided_at is null)
  select jsonb_build_object(
    'total', coalesce((select sum(total) from s), 0),
    'sales', (select count(*) from s),
    'cash', coalesce((select sum(paid_extra) from s where extra_method = 'efectivo'), 0),
    'digital', coalesce((select sum(paid_extra) from s where extra_method = 'qr_mp'), 0),
    'wallet', coalesce((select sum(from_wallet) from s), 0),
    'discount', coalesce((select sum(discount) from s), 0),
    'stations', coalesce((select jsonb_agg(x order by x->>'station') from (
        select jsonb_build_object('station', station, 'total', sum(total), 'cash', coalesce(sum(paid_extra) filter (where extra_method = 'efectivo'), 0),
          'digital', coalesce(sum(paid_extra) filter (where extra_method = 'qr_mp'), 0), 'wallet', sum(from_wallet), 'sales', count(*),
          'closed_cash', (select counted_cash from bar_closings c where c.event_id = p_event and c.station = s.station order by at desc limit 1)) x
          from s group by station) q), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(x order by (x->>'units')::int desc) from (
        select jsonb_build_object('product_id', (i->>'product_id'), 'name', p.name, 'units', sum((i->>'quantity')::int), 'amount', sum((i->>'quantity')::int * p.price)) x
          from s, jsonb_array_elements(s.items) i join bar_products p on p.id = (i->>'product_id')::uuid group by i->>'product_id', p.name) q), '[]'::jsonb),
    'hours', coalesce((select jsonb_agg(x order by x->>'hour') from (
        select jsonb_build_object('hour', to_char(date_trunc('hour', at at time zone 'America/Argentina/Buenos_Aires'), 'HH24:00'), 'total', sum(total)) x
          from s group by date_trunc('hour', at at time zone 'America/Argentina/Buenos_Aires')) q), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke execute on function public.bar_summary(uuid) from public, anon;
grant execute on function public.bar_summary(uuid) to authenticated;

-- Cierre de caja de una barra: lo que dice el sistema en efectivo contra lo contado.
create or replace function public.bar_close(p_event uuid, p_station text, p_counted int, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_sys int;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select coalesce(sum(paid_extra), 0) into v_sys from bar_sales where event_id = p_event and station = p_station and extra_method = 'efectivo' and voided_at is null;
  insert into bar_closings (event_id, station, system_cash, counted_cash, note) values (p_event, p_station, v_sys, p_counted, nullif(p_note, ''));
  return jsonb_build_object('system_cash', v_sys, 'counted_cash', p_counted, 'difference', p_counted - v_sys);
end $$;
revoke execute on function public.bar_close(uuid, text, int, text) from public, anon;
grant execute on function public.bar_close(uuid, text, int, text) to authenticated;
