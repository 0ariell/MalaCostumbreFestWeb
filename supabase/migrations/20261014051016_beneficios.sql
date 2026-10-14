-- APLICADA en Supabase el 14/10/2026 (versión 20261014051016) · plan 14 N3 beneficios.
-- Plan 14 · N3: Beneficios. Los dueños regalan por link (de un solo uso) QR de entrada (cualquier tipo,
-- también VIP), saldo para la barra, productos de la carta o descuentos. Quien abre el link lo reclama
-- con su cuenta (si no tiene, se registra y vuelve) y lo canjea en "Mis beneficios".
-- Sin borrados.

create table if not exists public.benefits (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  title text not null,
  kind text not null check (kind in ('entrada', 'saldo', 'producto', 'descuento')),
  ticket_type_id uuid references public.ticket_types(id),
  quantity int not null default 1 check (quantity > 0),
  amount int check (amount >= 0),
  product_id uuid references public.bar_products(id),
  pct int check (pct between 1 and 100),
  category text,
  note text,
  claim_until timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create table if not exists public.benefit_links (
  id uuid primary key default gen_random_uuid(),
  benefit_id uuid not null references public.benefits(id),
  event_id uuid not null references public.events(id),
  token text not null unique default encode(extensions.gen_random_bytes(9), 'hex'),
  claimed_by uuid references public.profiles(id),
  claimed_at timestamptz,
  redeemed_at timestamptz,
  order_id uuid references public.orders(id),
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists benefit_links_benefit on public.benefit_links (benefit_id);
create index if not exists benefit_links_claimed on public.benefit_links (claimed_by);
alter table public.benefits enable row level security;
alter table public.benefit_links enable row level security;
create policy benefits_read on public.benefits for select to authenticated
  using (event_id in (select private.my_owned_events())
         or id in (select benefit_id from public.benefit_links where claimed_by = auth.uid()));
create policy benefit_links_read on public.benefit_links for select to authenticated
  using (event_id in (select private.my_owned_events()) or claimed_by = auth.uid());

-- Crear un beneficio y sus links (solo dueños). Devuelve los códigos de los links.
create or replace function public.create_benefit(p_event uuid, p_title text, p_kind text, p_links int,
  p_ticket_type uuid default null, p_quantity int default 1, p_amount int default null, p_product uuid default null,
  p_pct int default null, p_category text default null, p_note text default null, p_claim_until timestamptz default null)
returns text[] language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_tokens text[] := '{}'; v_t text; i int;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede crear beneficios.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_title, ''))) < 3 then raise exception 'Poné un nombre (ej. Sorteo historia 25/10).' using errcode = '22023'; end if;
  if p_links is null or p_links < 1 or p_links > 200 then raise exception 'Entre 1 y 200 links.' using errcode = '22023'; end if;
  if p_kind = 'entrada' and not exists (select 1 from ticket_types where id = p_ticket_type and event_id = p_event) then
    raise exception 'Elegí qué entrada se regala.' using errcode = '22023'; end if;
  if p_kind = 'saldo' and coalesce(p_amount, 0) <= 0 then raise exception 'Poné el monto de saldo.' using errcode = '22023'; end if;
  if p_kind = 'producto' and not exists (select 1 from bar_products where id = p_product and event_id = p_event) then
    raise exception 'Elegí el producto de la carta.' using errcode = '22023'; end if;
  if p_kind = 'descuento' and coalesce(p_pct, 0) = 0 and coalesce(p_amount, 0) = 0 then
    raise exception 'Poné el %% o el monto de descuento.' using errcode = '22023'; end if;
  insert into benefits (event_id, title, kind, ticket_type_id, quantity, amount, product_id, pct, category, note, claim_until)
  values (p_event, btrim(p_title), p_kind, p_ticket_type, greatest(coalesce(p_quantity, 1), 1), p_amount, p_product, p_pct,
          nullif(p_category, ''), nullif(p_note, ''), p_claim_until)
  returning id into v_id;
  for i in 1 .. p_links loop
    insert into benefit_links (benefit_id, event_id) values (v_id, p_event) returning token into v_t;
    v_tokens := v_tokens || v_t;
  end loop;
  perform private.audit(p_event, 'beneficio.crear', 'benefit', v_id::text, jsonb_build_object('links', p_links, 'tipo', p_kind));
  return v_tokens;
end $$;
revoke execute on function public.create_benefit(uuid, text, text, int, uuid, int, int, uuid, int, text, text, timestamptz) from public, anon;
grant execute on function public.create_benefit(uuid, text, text, int, uuid, int, int, uuid, int, text, text, timestamptz) to authenticated;

-- Vista previa del link (sin sesión): qué es y si todavía se puede reclamar. No muestra quién lo tiene.
create or replace function public.benefit_preview(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object('title', b.title, 'kind', b.kind, 'quantity', b.quantity, 'amount', b.amount, 'pct', b.pct,
      'type_name', tt.name, 'product_name', bp.name,
      'state', case when l.revoked then 'anulado' when l.claimed_by is not null then 'reclamado'
                    when b.claim_until is not null and b.claim_until < now() then 'vencido' else 'disponible' end,
      'mine', l.claimed_by = auth.uid())
      from benefit_links l join benefits b on b.id = l.benefit_id
      left join ticket_types tt on tt.id = b.ticket_type_id left join bar_products bp on bp.id = b.product_id
     where l.token = p_token), jsonb_build_object('state', 'no_existe'));
$$;
revoke execute on function public.benefit_preview(text) from public;
grant execute on function public.benefit_preview(text) to anon, authenticated;

-- Reclamar: el link queda en la cuenta de quien lo abrió (una sola cuenta por link).
create or replace function public.claim_benefit(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_l benefit_links; v_until timestamptz;
begin
  if auth.uid() is null then raise exception 'Ingresá para reclamar tu beneficio.' using errcode = '28000'; end if;
  select l.* into v_l from benefit_links l where l.token = p_token for update;
  if not found then raise exception 'Ese link no existe.' using errcode = '22023'; end if;
  select claim_until into v_until from benefits where id = v_l.benefit_id;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.claimed_by = auth.uid() then return v_l.id; end if;
  if v_l.claimed_by is not null then raise exception 'Este link ya lo reclamó otra persona.' using errcode = '22023'; end if;
  if v_until is not null and v_until < now() then raise exception 'Se venció el plazo para reclamarlo.' using errcode = '22023'; end if;
  update benefit_links set claimed_by = auth.uid(), claimed_at = now() where id = v_l.id;
  perform private.audit(v_l.event_id, 'beneficio.reclamar', 'benefit_link', v_l.id::text, '{}'::jsonb);
  return v_l.id;
end $$;
revoke execute on function public.claim_benefit(text) from public, anon;
grant execute on function public.claim_benefit(text) to authenticated;

-- Canjear: entrada → se emite (sin pago, sin comisión); saldo → se suma a la consumición de su entrada;
-- producto y descuento → quedan listos para usar en la barra (escaneando su QR).
create or replace function public.redeem_benefit(p_link uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_l benefit_links; v_b benefits; v_p profiles; v_t ticket_types; v_batch batches; v_order uuid; v_ticket tickets; v_w uuid;
begin
  select * into v_l from benefit_links where id = p_link and claimed_by = auth.uid() for update;
  if not found then raise exception 'Este beneficio no es tuyo.' using errcode = '42501'; end if;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.redeemed_at is not null then return jsonb_build_object('ok', true, 'repetido', true, 'order_id', v_l.order_id); end if;
  select * into v_b from benefits where id = v_l.benefit_id;
  select * into v_p from profiles where id = auth.uid();

  if v_b.kind = 'entrada' then
    if regexp_replace(coalesce(v_p.dni, ''), '[^0-9]', '', 'g') !~ '^[0-9]{7,8}$' then
      raise exception 'Completá tu DNI en tu cuenta para sacar la entrada.' using errcode = '22023'; end if;
    select * into v_t from ticket_types where id = v_b.ticket_type_id;
    select * into v_batch from batches where ticket_type_id = v_t.id and sold + reserved + v_b.quantity <= quota order by sort_order limit 1 for update;
    if not found then raise exception 'No quedan lugares de % para canjear. Escribinos.', v_t.name using errcode = '22023'; end if;
    v_order := gen_random_uuid();
    insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, fees, total,
                        reserved_until, created_by, short_code, pay_method)
    values (v_order, v_l.event_id, auth.uid(), v_p.name, regexp_replace(v_p.dni, '[^0-9]', '', 'g'), v_p.email, 'online', 'pendiente', 0, 0, 0,
            now() + interval '5 minutes', auth.uid(), private.new_short_code(), 'beneficio');
    update batches set reserved = reserved + v_b.quantity where id = v_batch.id;
    insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values (v_order, v_batch.id, v_t.id, v_b.quantity, 0, 0);
    perform confirm_payment(v_order, 'BENEFICIO-' || v_l.token, true);
    update benefit_links set redeemed_at = now(), order_id = v_order where id = v_l.id;
  elsif v_b.kind = 'saldo' then
    -- Se suma al saldo de su entrada (el del grupo, si es un grupo). Sin entrada todavía, no se puede.
    select * into v_ticket from tickets where owner_id = auth.uid() and event_id = v_l.event_id and status = 'valida'
     order by (wallet_id is not null) desc, (pass_id = id) desc limit 1;
    if not found then raise exception 'Primero necesitás una entrada: el saldo se carga en su QR.' using errcode = '22023'; end if;
    v_w := v_ticket.wallet_id;
    if v_w is null then
      insert into wallets (event_id, label, initial, balance) values (v_l.event_id, v_p.name, 0, 0) returning id into v_w;
      update tickets set wallet_id = v_w where pass_id = coalesce(v_ticket.pass_id, v_ticket.id) and wallet_id is null;
    end if;
    update wallets set balance = balance + v_b.amount, initial = initial + v_b.amount where id = v_w;
    insert into wallet_txns (wallet_id, amount, reason, by) values (v_w, v_b.amount, 'ajuste', auth.uid());
    update benefit_links set redeemed_at = now() where id = v_l.id;
  else
    -- Producto o descuento: se activa y lo usa la barra al escanear su QR.
    update benefit_links set redeemed_at = now() where id = v_l.id;
  end if;
  perform private.audit(v_l.event_id, 'beneficio.canjear', 'benefit_link', v_l.id::text, jsonb_build_object('tipo', v_b.kind));
  return jsonb_build_object('ok', true, 'kind', v_b.kind, 'order_id', v_order);
end $$;
revoke execute on function public.redeem_benefit(uuid) from public, anon;
grant execute on function public.redeem_benefit(uuid) to authenticated;

-- Anular un link (por ejemplo, si se filtró). Lo ya canjeado no se deshace.
create or replace function public.revoke_benefit_link(p_link uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_ev uuid;
begin
  select event_id into v_ev from benefit_links where id = p_link;
  if v_ev is null or not private.is_owner(v_ev) then raise exception 'Solo un dueño puede anular beneficios.' using errcode = '42501'; end if;
  update benefit_links set revoked = true where id = p_link and redeemed_at is null;
  perform private.audit(v_ev, 'beneficio.anular', 'benefit_link', p_link::text, '{}'::jsonb);
end $$;
revoke execute on function public.revoke_benefit_link(uuid) from public, anon;
grant execute on function public.revoke_benefit_link(uuid) to authenticated;
