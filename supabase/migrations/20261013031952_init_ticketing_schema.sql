-- =============================================================================
-- Mala Costumbre · esquema inicial (Supabase / Postgres 15+)
--
-- Principios (docs/seguridad.md):
--   1. RLS activado en TODAS las tablas. Sin política = sin acceso.
--   2. El navegador solo LEE (según su rol). Toda escritura de negocio pasa por
--      funciones RPC `security definer` que validan permisos, cupos y topes
--      dentro de una transacción (con bloqueos de fila donde hace falta).
--   3. Los pagos solo se confirman desde la Edge Function del webhook de MP
--      (service_role). Nunca desde el navegador.
--   4. La auditoría es de solo inserción.
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type app_role       as enum ('owner', 'organizador', 'rrpp', 'puerta', 'barra', 'cliente');
create type event_status   as enum ('borrador', 'en_venta', 'agotado', 'finalizado');
create type ticket_kind    as enum ('general', 'barra', 'vip', 'mesa');
create type sale_channel   as enum ('online', 'efectivo', 'puerta');
create type order_status   as enum ('pendiente', 'pagada', 'expirada', 'reembolsada', 'anulada');
create type ticket_status  as enum ('valida', 'usada', 'anulada');
create type guest_kind     as enum ('free', 'descuento', 'free_consumicion');
create type cash_kind      as enum ('venta', 'rendicion', 'entrega', 'ajuste');
create type commission_calc as enum ('porcentaje', 'fijo_por_entrada');
create type commission_beneficiary as enum ('rrpp', 'organizador');
create type commission_channel as enum ('online', 'efectivo', 'ambas');

-- -----------------------------------------------------------------------------
-- Tablas
-- -----------------------------------------------------------------------------
create table events (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  starts_at   timestamptz not null,
  venue       text not null,
  address     text not null default '',
  capacity    int  not null check (capacity > 0),
  doors_open  text not null default '',
  min_age     int  not null default 18,
  status      event_status not null default 'borrador',
  settings    jsonb not null default '{"mp_fee_pct":6,"reservation_minutes":15,"transfer_deadline_hours":24,"qr_rotation_seconds":30}',
  created_at  timestamptz not null default now()
);

create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  name        text not null,
  email       text not null unique,
  dni         text not null default '',
  phone       text,
  birth_date  date,
  marketing_opt_in boolean not null default false,
  created_at  timestamptz not null default now()
);
create index on profiles (dni);

create table event_roles (
  user_id   uuid not null references profiles(id) on delete cascade,
  event_id  uuid not null references events(id) on delete cascade,
  role      app_role not null,
  parent_id uuid references profiles(id),          -- rrpp → su organizador
  active    boolean not null default true,
  primary key (user_id, event_id, role)
);
create index on event_roles (event_id, role);
create index on event_roles (parent_id);

create table ticket_types (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references events(id) on delete cascade,
  name           text not null,
  kind           ticket_kind not null,
  description    text not null default '',
  people_per_unit int not null default 1 check (people_per_unit > 0),
  bar_credit     int not null default 0 check (bar_credit >= 0),
  max_per_order  int not null default 10 check (max_per_order > 0),
  sort_order     int not null default 0
);

create table batches (
  id             uuid primary key default gen_random_uuid(),
  ticket_type_id uuid not null references ticket_types(id) on delete cascade,
  name           text not null,
  sort_order     int not null,
  price          int not null check (price > 0),
  service_fee    int not null default 0 check (service_fee >= 0),
  quota          int not null check (quota >= 0),
  sold           int not null default 0,
  reserved       int not null default 0,
  opens_at       timestamptz,
  closes_at      timestamptz,
  check (sold >= 0 and reserved >= 0 and sold + reserved <= quota)   -- imposible sobrevender
);

create table promoters (
  user_id      uuid not null references profiles(id) on delete cascade,
  event_id     uuid not null references events(id) on delete cascade,
  code         text not null,
  slug         text not null,
  guest_quota  int not null default 10,
  cash_limit   int not null default 100000,
  primary key (user_id, event_id),
  unique (event_id, slug),
  unique (event_id, code)
);

create table coupons (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references events(id) on delete cascade,
  code         text not null,
  kind         text not null check (kind in ('porcentaje', 'monto')),
  value        int not null check (value > 0),
  max_uses     int not null,
  uses         int not null default 0 check (uses <= max_uses),
  promoter_id  uuid references profiles(id),
  active       boolean not null default true,
  unique (event_id, code)
);

create table orders (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references events(id),
  buyer_id       uuid not null references profiles(id),
  buyer_name     text not null,
  buyer_dni      text not null,
  buyer_email    text not null,
  promoter_id    uuid references profiles(id),
  coupon_code    text,
  channel        sale_channel not null,
  status         order_status not null default 'pendiente',
  subtotal       int not null,
  fees           int not null default 0,
  total          int not null,
  reserved_until timestamptz,
  mp_preference_id text,
  mp_payment_id  text unique,                 -- idempotencia del webhook
  created_by     uuid not null references profiles(id),
  created_at     timestamptz not null default now(),
  paid_at        timestamptz
);
create index on orders (event_id, status);
create index on orders (promoter_id);
create index on orders (buyer_id);

create table order_items (
  order_id       uuid not null references orders(id) on delete cascade,
  batch_id       uuid not null references batches(id),
  ticket_type_id uuid not null references ticket_types(id),
  quantity       int not null check (quantity > 0),
  unit_price     int not null,
  unit_fee       int not null default 0,
  primary key (order_id, batch_id)
);

create table wallets (
  id        uuid primary key default gen_random_uuid(),
  event_id  uuid not null references events(id),
  label     text not null,
  initial   int not null check (initial >= 0),
  balance   int not null check (balance >= 0)       -- nunca negativo
);

create table tickets (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references orders(id),
  event_id     uuid not null references events(id),
  ticket_type_id uuid not null references ticket_types(id),
  batch_id     uuid not null references batches(id),
  owner_id     uuid references profiles(id),
  holder_name  text not null,
  holder_dni   text not null,
  holder_email text,
  status       ticket_status not null default 'valida',
  wallet_id    uuid references wallets(id),
  seat_role    text check (seat_role in ('titular', 'invitado')),
  promoter_id  uuid references profiles(id),
  used_at      timestamptz,
  transfers    int not null default 0
);
create index on tickets (owner_id);
create index on tickets (event_id, holder_dni);
create index on tickets (promoter_id);

-- El secreto que firma el QR vive aparte, en una tabla SIN políticas RLS:
-- nadie la lee por la API (ni el dueño). Solo las funciones security definer
-- y las Edge Functions con service_role (qr-token, check-in).
create table ticket_secrets (
  ticket_id  uuid primary key references tickets(id) on delete cascade,
  secret     text not null default encode(extensions.gen_random_bytes(16), 'hex'),
  rotated_at timestamptz not null default now()
);

create table wallet_txns (
  id         uuid primary key default gen_random_uuid(),
  wallet_id  uuid not null references wallets(id),
  amount     int not null,
  reason     text not null check (reason in ('credito_inicial', 'consumo', 'ajuste')),
  bar_sale_id uuid,
  at         timestamptz not null default now(),
  by         uuid references profiles(id)
);

create table guest_list (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references events(id),
  promoter_id   uuid not null references profiles(id),
  name          text not null,
  dni           text not null,
  kind          guest_kind not null,
  valid_until   text,                                  -- 'HH:MM' de la noche
  discount_pct  int,
  checked_in_at timestamptz,
  created_at    timestamptz not null default now(),
  unique (event_id, dni)
);

create table checkins (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events(id),
  ticket_id  uuid references tickets(id),
  guest_id   uuid references guest_list(id),
  direction  text not null check (direction in ('in', 'out')),
  gate       text not null,
  device_id  text not null,
  scanned_by uuid not null references profiles(id),
  at         timestamptz not null default now(),
  offline    boolean not null default false,
  check ((ticket_id is null) <> (guest_id is null))
);

create table cash_ledger (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references events(id),
  kind          cash_kind not null,
  amount        int not null,
  promoter_id   uuid references profiles(id),
  organizer_id  uuid references profiles(id),
  order_id      uuid references orders(id),
  reconciled    boolean not null default false,
  reconciled_by uuid references profiles(id),
  at            timestamptz not null default now(),
  by            uuid not null references profiles(id),
  note          text
);
create index on cash_ledger (event_id, promoter_id);

create table bar_products (
  id        uuid primary key default gen_random_uuid(),
  event_id  uuid not null references events(id),
  name      text not null,
  category  text not null,
  price     int not null check (price >= 0),
  active    boolean not null default true
);

create table bar_sales (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references events(id),
  station      text not null,
  items        jsonb not null,
  total        int not null,
  from_wallet  int not null default 0,
  wallet_id    uuid references wallets(id),
  paid_extra   int not null default 0,
  extra_method text check (extra_method in ('efectivo', 'qr_mp')),
  at           timestamptz not null default now(),
  by           uuid not null references profiles(id)
);

create table commission_rules (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid not null references events(id),
  name            text not null,
  beneficiary     commission_beneficiary not null,
  ticket_type_id  uuid references ticket_types(id),
  batch_id        uuid references batches(id),
  promoter_id     uuid references profiles(id),
  calc            commission_calc not null,
  tiers           jsonb not null,               -- [{"from":0,"value":8},{"from":30,"value":10}]
  applies_to      commission_channel not null default 'ambas',
  requires_check_in boolean not null default false,
  active          boolean not null default true
);

create table blacklist (
  event_id  uuid not null references events(id),
  dni       text not null,
  name      text not null,
  reason    text not null,
  at        timestamptz not null default now(),
  by        uuid not null references profiles(id),
  primary key (event_id, dni)
);

create table audit_log (
  id         bigint generated always as identity primary key,
  event_id   uuid,
  at         timestamptz not null default now(),
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  text,
  detail     jsonb not null default '{}'
);
create index on audit_log (event_id, at desc);

-- -----------------------------------------------------------------------------
-- Helpers de autorización (stable, security definer para poder leer event_roles)
-- -----------------------------------------------------------------------------
create or replace function private.has_role(p_event uuid, p_role app_role)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from event_roles
                 where user_id = auth.uid() and event_id = p_event and role = p_role and active);
$$;

create or replace function private.is_owner(p_event uuid)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select private.has_role(p_event, 'owner');
$$;

-- Públicas visibles para el usuario actual: él mismo + su equipo (si es organizador).
create or replace function private.visible_promoters(p_event uuid)
returns setof uuid language sql stable security definer set search_path = public, extensions as $$
  select auth.uid()
  union
  select user_id from event_roles
   where event_id = p_event and role = 'rrpp' and parent_id = auth.uid() and private.has_role(p_event, 'organizador');
$$;

create or replace function private.audit(p_event uuid, p_action text, p_entity text, p_entity_id text, p_detail jsonb)
returns void language sql security definer set search_path = public, extensions as $$
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_detail, '{}'));
$$;

-- -----------------------------------------------------------------------------
-- RLS: lecturas. Las escrituras de negocio van por RPC (abajo).
-- -----------------------------------------------------------------------------
alter table events            enable row level security;
alter table profiles          enable row level security;
alter table event_roles       enable row level security;
alter table ticket_types      enable row level security;
alter table batches           enable row level security;
alter table promoters         enable row level security;
alter table coupons           enable row level security;
alter table orders            enable row level security;
alter table order_items       enable row level security;
alter table wallets           enable row level security;
alter table tickets           enable row level security;
alter table wallet_txns       enable row level security;
alter table guest_list        enable row level security;
alter table checkins          enable row level security;
alter table cash_ledger       enable row level security;
alter table bar_products      enable row level security;
alter table bar_sales         enable row level security;
alter table commission_rules  enable row level security;
alter table blacklist         enable row level security;
alter table audit_log         enable row level security;
alter table ticket_secrets    enable row level security;   -- sin políticas a propósito

-- Catálogo público (la landing lo lee sin login)
create policy "eventos visibles"   on events       for select using (status <> 'borrador' or private.is_owner(id));
create policy "tipos visibles"     on ticket_types for select using (true);
create policy "tandas visibles"    on batches      for select using (true);
create policy "carta visible"      on bar_products for select using (true);
create policy "slugs de públicas"  on promoters    for select using (true);   -- solo slug/código; columnas sensibles abajo

-- Perfiles: cada uno el suyo; el owner los del evento
create policy "mi perfil"          on profiles for select using (id = auth.uid());
create policy "editar mi perfil"   on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "owner ve perfiles"  on profiles for select using (
  exists (select 1 from event_roles r where r.user_id = auth.uid() and r.role = 'owner' and r.active));

create policy "mis roles"          on event_roles for select using (user_id = auth.uid() or private.is_owner(event_id)
                                                                  or parent_id = auth.uid());

-- Órdenes: comprador, pública/organizador (su alcance) y owner
create policy "ordenes visibles" on orders for select using (
  buyer_id = auth.uid()
  or private.is_owner(event_id)
  or promoter_id in (select private.visible_promoters(event_id)));
create policy "items visibles" on order_items for select using (
  exists (select 1 from orders o where o.id = order_id));   -- hereda la política de orders

-- Entradas: el dueño y el owner. Puerta y barra NO leen la tabla: usan RPC.
create policy "mis entradas" on tickets for select using (owner_id = auth.uid() or private.is_owner(event_id));
revoke all on ticket_secrets from anon, authenticated;

create policy "mis billeteras" on wallets for select using (
  private.is_owner(event_id) or exists (select 1 from tickets t where t.wallet_id = wallets.id and t.owner_id = auth.uid()));

create policy "listas visibles" on guest_list for select using (
  private.is_owner(event_id) or promoter_id in (select private.visible_promoters(event_id)));

create policy "caja visible" on cash_ledger for select using (
  private.is_owner(event_id) or promoter_id in (select private.visible_promoters(event_id)) or organizer_id = auth.uid());

create policy "owner: checkins"   on checkins          for select using (private.is_owner(event_id));
create policy "owner: barra"      on bar_sales         for select using (private.is_owner(event_id) or (by = auth.uid()));
create policy "owner: wallet txns" on wallet_txns      for select using (
  exists (select 1 from wallets w where w.id = wallet_id and private.is_owner(w.event_id)));
create policy "owner: comisiones" on commission_rules  for select using (private.is_owner(event_id) or private.has_role(event_id, 'rrpp') or private.has_role(event_id, 'organizador'));
create policy "owner: cupones"    on coupons           for select using (private.is_owner(event_id) or promoter_id = auth.uid());
create policy "owner: blacklist"  on blacklist         for select using (private.is_owner(event_id));
create policy "owner: auditoría"  on audit_log         for select using (private.is_owner(event_id));

-- Configuración: solo owner puede escribir directo en el catálogo
create policy "owner edita evento"  on events           for update using (private.is_owner(id));
create policy "owner edita tipos"   on ticket_types     for all using (private.is_owner(event_id)) with check (private.is_owner(event_id));
create policy "owner edita tandas"  on batches          for update using (
  exists (select 1 from ticket_types t where t.id = ticket_type_id and private.is_owner(t.event_id)));
create policy "owner edita carta"   on bar_products     for all using (private.is_owner(event_id)) with check (private.is_owner(event_id));
create policy "owner edita reglas"  on commission_rules for all using (private.is_owner(event_id)) with check (private.is_owner(event_id));
create policy "owner edita cupones" on coupons          for all using (private.is_owner(event_id)) with check (private.is_owner(event_id));
create policy "owner blacklist"     on blacklist        for all using (private.is_owner(event_id)) with check (private.is_owner(event_id));

-- La auditoría no se modifica nunca
revoke update, delete on audit_log from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Auditoría automática de cambios sensibles
-- -----------------------------------------------------------------------------
create or replace function private.trg_audit() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_event uuid;
begin
  v_event := case when tg_table_name = 'events'
                  then (to_jsonb(coalesce(new, old)) ->> 'id')::uuid
                  else (to_jsonb(coalesce(new, old)) ->> 'event_id')::uuid end;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_event, auth.uid(), lower(tg_op), tg_table_name, (to_jsonb(coalesce(new, old)) ->> 'id'),
          jsonb_build_object('antes', to_jsonb(old), 'despues', to_jsonb(new)));
  return coalesce(new, old);
end $$;

create or replace function private.trg_ticket_secret() returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin insert into ticket_secrets (ticket_id) values (new.id); return new; end $$;
create trigger ticket_secret_on_insert after insert on tickets for each row execute function private.trg_ticket_secret();

create trigger audit_batches     after update on batches          for each row execute function private.trg_audit();
create trigger audit_rules       after insert or update or delete on commission_rules for each row execute function private.trg_audit();
create trigger audit_roles       after insert or update or delete on event_roles      for each row execute function private.trg_audit();
create trigger audit_blacklist   after insert or delete on blacklist for each row execute function private.trg_audit();
create trigger audit_events      after update on events           for each row execute function private.trg_audit();

-- Precio y cupo: el cupo no puede quedar por debajo de lo vendido (lo garantiza el CHECK de batches).

-- -----------------------------------------------------------------------------
-- RPC: compra online (paso 1). La Edge Function mp-create-preference la llama
-- con el JWT del comprador y después crea la preferencia en Mercado Pago.
-- -----------------------------------------------------------------------------
create or replace function create_order(p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text default null, p_coupon text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_order uuid := gen_random_uuid();
  v_uid uuid := auth.uid();
  v_item jsonb; v_type ticket_types; v_batch batches;
  v_sub int := 0; v_fees int := 0; v_disc int := 0;
  v_promoter uuid; v_coupon coupons; v_mins int;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if exists (select 1 from blacklist where event_id = p_event and dni = p_buyer->>'dni') then
    raise exception 'No podemos procesar esta compra';
  end if;
  select (settings->>'reservation_minutes')::int into v_mins from events where id = p_event and status = 'en_venta';
  if v_mins is null then raise exception 'El evento no está a la venta'; end if;

  select user_id into v_promoter from promoters
   where event_id = p_event and (lower(slug) = lower(p_promoter_code) or lower(code) = lower(p_promoter_code));

  insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status,
                      subtotal, fees, total, reserved_until, created_by)
  values (v_order, p_event, v_uid, p_buyer->>'name', p_buyer->>'dni', p_buyer->>'email', v_promoter, 'online', 'pendiente',
          0, 0, 0, now() + make_interval(mins => v_mins), v_uid);

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_type from ticket_types where id = (v_item->>'ticket_type_id')::uuid and event_id = p_event;
    if not found then raise exception 'Tipo de entrada inválido'; end if;
    if (v_item->>'quantity')::int > v_type.max_per_order then raise exception 'Máximo % por compra', v_type.max_per_order; end if;

    -- Tanda activa, bloqueada para que dos compras simultáneas no se pisen
    select * into v_batch from batches
     where ticket_type_id = v_type.id
       and sold + reserved < quota
       and (opens_at is null or opens_at <= now())
       and (closes_at is null or closes_at > now())
     order by sort_order limit 1
     for update;
    if not found then raise exception '% está agotada', v_type.name; end if;
    if v_batch.quota - v_batch.sold - v_batch.reserved < (v_item->>'quantity')::int then
      raise exception 'Quedan % de %', v_batch.quota - v_batch.sold - v_batch.reserved, v_type.name;
    end if;

    update batches set reserved = reserved + (v_item->>'quantity')::int where id = v_batch.id;
    insert into order_items values (v_order, v_batch.id, v_type.id, (v_item->>'quantity')::int, v_batch.price, v_batch.service_fee);
    v_sub  := v_sub  + v_batch.price * (v_item->>'quantity')::int;
    v_fees := v_fees + v_batch.service_fee * (v_item->>'quantity')::int;
  end loop;

  if p_coupon is not null then
    select * into v_coupon from coupons where event_id = p_event and lower(code) = lower(p_coupon) and active and uses < max_uses for update;
    if not found then raise exception 'Cupón inválido'; end if;
    v_disc := case when v_coupon.kind = 'porcentaje' then (v_sub * v_coupon.value) / 100 else least(v_coupon.value, v_sub) end;
    update orders set coupon_code = v_coupon.code where id = v_order;
  end if;

  update orders set subtotal = v_sub - v_disc, fees = v_fees, total = v_sub - v_disc + v_fees where id = v_order;
  return v_order;
end $$;

-- -----------------------------------------------------------------------------
-- RPC: confirmar pago (paso 2). SOLO la Edge Function mp-webhook (service_role),
-- después de consultar el pago a la API de MP. Idempotente por mp_payment_id.
-- -----------------------------------------------------------------------------
create or replace function confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_t ticket_types; v_w uuid; v_shared uuid; n int;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if v_o.status = 'pagada' then return; end if;                       -- webhook repetido
  if v_o.status <> 'pendiente' then raise exception 'Orden no pendiente'; end if;

  for v_i in select * from order_items where order_id = p_order loop
    update batches set reserved = greatest(0, reserved - v_i.quantity),
                       sold = sold + case when p_approved then v_i.quantity else 0 end
     where id = v_i.batch_id;
  end loop;

  if not p_approved then
    update orders set status = 'expirada' where id = p_order;
    return;
  end if;

  update orders set status = 'pagada', paid_at = now(), mp_payment_id = p_mp_payment_id where id = p_order;
  update coupons set uses = uses + 1 where event_id = v_o.event_id and code = v_o.coupon_code;

  for v_i in select * from order_items where order_id = p_order loop
    select * into v_t from ticket_types where id = v_i.ticket_type_id;
    v_shared := null;
    if v_t.kind = 'mesa' and v_t.bar_credit > 0 then
      insert into wallets (event_id, label, initial, balance)
      values (v_o.event_id, 'Mesa de ' || v_o.buyer_name, v_t.bar_credit * v_i.quantity, v_t.bar_credit * v_i.quantity)
      returning id into v_shared;
    end if;
    for n in 1 .. v_i.quantity * v_t.people_per_unit loop
      v_w := v_shared;
      if v_w is null and v_t.bar_credit > 0 then
        insert into wallets (event_id, label, initial, balance) values (v_o.event_id, v_o.buyer_name, v_t.bar_credit, v_t.bar_credit)
        returning id into v_w;
      end if;
      insert into tickets (order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email,
                           wallet_id, seat_role, promoter_id)
      values (p_order, v_o.event_id, v_t.id, v_i.batch_id, v_o.buyer_id,
              case when v_t.kind = 'mesa' and n > 1 then 'Invitado ' || n || ' · mesa ' || split_part(v_o.buyer_name, ' ', 1) else v_o.buyer_name end,
              case when v_t.kind = 'mesa' and n > 1 then '—' else v_o.buyer_dni end,
              v_o.buyer_email, v_w,
              case when v_t.kind = 'mesa' then case when n = 1 then 'titular' else 'invitado' end end,
              v_o.promoter_id);
    end loop;
  end loop;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, null, 'orden.pagada', 'order', p_order::text, jsonb_build_object('mp_payment_id', p_mp_payment_id, 'total', v_o.total));
end $$;
revoke execute on function confirm_payment(uuid, text, boolean) from public, anon, authenticated;

-- Libera reservas vencidas. Programar con pg_cron:  select cron.schedule('expirar-reservas', '* * * * *', 'select expire_reservations()');
create or replace function expire_reservations() returns int language plpgsql security definer set search_path = public, extensions as $$
declare v_o record; n int := 0;
begin
  for v_o in select id from orders where status = 'pendiente' and reserved_until < now() for update skip locked loop
    perform confirm_payment(v_o.id, null, false);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function expire_reservations() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RPC: venta en efectivo de una pública (con tope de deuda)
-- -----------------------------------------------------------------------------
create or replace function cash_sale(p_event uuid, p_ticket_type uuid, p_quantity int, p_buyer jsonb)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid(); v_p promoters; v_batch batches; v_type ticket_types;
  v_owed int; v_amount int; v_order uuid; v_buyer uuid; v_parent uuid;
begin
  if not (private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then raise exception 'Sin permiso'; end if;
  select * into v_p from promoters where user_id = v_uid and event_id = p_event for update;   -- serializa sus ventas
  if not found then raise exception 'No tenés código de pública'; end if;
  if exists (select 1 from blacklist where event_id = p_event and dni = p_buyer->>'dni') then raise exception 'DNI bloqueado'; end if;

  select * into v_type from ticket_types where id = p_ticket_type and event_id = p_event;
  if p_quantity < 1 or p_quantity > v_type.max_per_order then raise exception 'Cantidad inválida'; end if;
  select * into v_batch from batches
   where ticket_type_id = p_ticket_type and sold + reserved < quota
     and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
   order by sort_order limit 1 for update;
  if not found or v_batch.quota - v_batch.sold - v_batch.reserved < p_quantity then raise exception 'Sin cupo'; end if;

  v_amount := v_batch.price * p_quantity;
  select coalesce(sum(amount) filter (where kind in ('venta', 'ajuste')), 0) - coalesce(sum(amount) filter (where kind = 'rendicion'), 0)
    into v_owed from cash_ledger where event_id = p_event and promoter_id = v_uid;
  if v_owed + v_amount > v_p.cash_limit then raise exception 'Superás tu tope de efectivo: rendí primero'; end if;

  -- El comprador: perfil existente por mail o se invita (la Edge Function crea el auth.user)
  select id into v_buyer from profiles where lower(email) = lower(p_buyer->>'email');
  if v_buyer is null then raise exception 'COMPRADOR_NUEVO'; end if;   -- la Edge Function invita y reintenta

  insert into orders (event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status, subtotal, total, created_by, paid_at)
  values (p_event, v_buyer, p_buyer->>'name', p_buyer->>'dni', p_buyer->>'email', v_uid, 'efectivo', 'pendiente', v_amount, v_amount, v_uid, now())
  returning id into v_order;
  insert into order_items values (v_order, v_batch.id, p_ticket_type, p_quantity, v_batch.price, 0);
  update batches set reserved = reserved + p_quantity where id = v_batch.id;
  perform confirm_payment(v_order, null, true);

  select parent_id into v_parent from event_roles where user_id = v_uid and event_id = p_event and role = 'rrpp';
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, order_id, by)
  values (p_event, 'venta', v_amount, v_uid, coalesce(v_parent, v_uid), v_order, v_uid);
  perform private.audit(p_event, 'venta.efectivo', 'order', v_order::text, jsonb_build_object('monto', v_amount));
  return v_order;
end $$;

-- -----------------------------------------------------------------------------
-- RPC: caja (rendición y conciliación)
-- -----------------------------------------------------------------------------
create or replace function receive_cash(p_event uuid, p_promoter uuid, p_amount int)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_owed int; v_parent uuid;
begin
  select parent_id into v_parent from event_roles where user_id = p_promoter and event_id = p_event and role = 'rrpp';
  if not (private.is_owner(p_event) or (private.has_role(p_event, 'organizador') and v_parent = auth.uid())) then raise exception 'Sin permiso'; end if;
  perform 1 from promoters where user_id = p_promoter and event_id = p_event for update;
  select coalesce(sum(amount) filter (where kind in ('venta', 'ajuste')), 0) - coalesce(sum(amount) filter (where kind = 'rendicion'), 0)
    into v_owed from cash_ledger where event_id = p_event and promoter_id = p_promoter;
  if p_amount <= 0 or p_amount > v_owed then raise exception 'Monto inválido (debe %)', v_owed; end if;
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, by)
  values (p_event, 'rendicion', p_amount, p_promoter, coalesce(v_parent, auth.uid()), auth.uid());
  perform private.audit(p_event, 'caja.rendicion', 'cash', p_promoter::text, jsonb_build_object('monto', p_amount));
end $$;

create or replace function reconcile_cash(p_entry uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_e cash_ledger;
begin
  select * into v_e from cash_ledger where id = p_entry and kind = 'rendicion' for update;
  if not found or not private.is_owner(v_e.event_id) then raise exception 'Sin permiso'; end if;
  if v_e.reconciled then return; end if;
  update cash_ledger set reconciled = true, reconciled_by = auth.uid() where id = p_entry;
  perform private.audit(v_e.event_id, 'caja.conciliar', 'cash', p_entry::text, jsonb_build_object('monto', v_e.amount));
end $$;

-- -----------------------------------------------------------------------------
-- RPC: listas free
-- -----------------------------------------------------------------------------
create or replace function add_guest(p_event uuid, p_name text, p_dni text, p_kind guest_kind)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_p promoters; v_n int; v_id uuid;
begin
  select * into v_p from promoters where user_id = auth.uid() and event_id = p_event for update;
  if not found then raise exception 'Sin lista asignada'; end if;
  select count(*) into v_n from guest_list where event_id = p_event and promoter_id = auth.uid();
  if v_n >= v_p.guest_quota then raise exception 'Llegaste a tu cupo de %', v_p.guest_quota; end if;
  if exists (select 1 from blacklist where event_id = p_event and dni = p_dni) then raise exception 'DNI bloqueado'; end if;
  insert into guest_list (event_id, promoter_id, name, dni, kind, valid_until, discount_pct)
  values (p_event, auth.uid(), p_name, p_dni, p_kind,
          case p_kind when 'free' then '01:30' when 'descuento' then '02:00' end,
          case p_kind when 'descuento' then 50 end)
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- RPC: puerta. El token se verifica en la Edge Function `check-in` (que conoce
-- QR_SIGNING_SECRET); esta función hace la parte transaccional.
-- -----------------------------------------------------------------------------
create or replace function check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean default false, p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_t tickets; v_bal int;
begin
  select * into v_t from tickets where id = p_ticket for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_t.event_id, 'puerta') and not private.is_owner(v_t.event_id) then raise exception 'Sin permiso'; end if;
  if v_t.status = 'anulada' then return jsonb_build_object('ok', false, 'reason', 'anulada'); end if;
  if v_t.status = 'usada' then return jsonb_build_object('ok', false, 'reason', 'usada', 'used_at', v_t.used_at, 'name', v_t.holder_name); end if;
  if exists (select 1 from blacklist where event_id = v_t.event_id and dni = v_t.holder_dni) then
    return jsonb_build_object('ok', false, 'reason', 'blacklist', 'name', v_t.holder_name);
  end if;
  update tickets set status = 'usada', used_at = p_at where id = p_ticket;
  insert into checkins (event_id, ticket_id, direction, gate, device_id, scanned_by, at, offline)
  values (v_t.event_id, p_ticket, 'in', p_gate, p_device, auth.uid(), p_at, p_offline);
  select balance into v_bal from wallets where id = v_t.wallet_id;
  return jsonb_build_object('ok', true, 'name', v_t.holder_name, 'dni', v_t.holder_dni, 'wallet_balance', v_bal);
end $$;

-- Lista de validación para el modo sin señal: id, hash del secreto, DNI y estado.
create or replace function door_offline_list(p_event uuid)
returns table (ticket_id uuid, holder_name text, holder_dni text, status ticket_status, secret_hash text)
language sql stable security definer set search_path = public, extensions as $$
  select t.id, t.holder_name, t.holder_dni, t.status, encode(extensions.digest(s.secret, 'sha256'), 'hex')
    from tickets t join ticket_secrets s on s.ticket_id = t.id
   where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;

-- -----------------------------------------------------------------------------
-- RPC: barra (descuenta saldo sin permitir negativos)
-- -----------------------------------------------------------------------------
create or replace function bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_total int; v_bal int := 0; v_from int := 0; v_sale uuid;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso'; end if;
  select sum(p.price * (i->>'quantity')::int) into v_total
    from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event and p.active;
  if v_total is null or v_total <= 0 then raise exception 'Pedido inválido'; end if;
  if p_wallet is not null then
    select balance into v_bal from wallets where id = p_wallet and event_id = p_event for update;
    v_from := least(coalesce(v_bal, 0), v_total);
    update wallets set balance = balance - v_from where id = p_wallet;
  end if;
  insert into bar_sales (event_id, station, items, total, from_wallet, wallet_id, paid_extra, extra_method, by)
  values (p_event, p_station, p_items, v_total, v_from, p_wallet, v_total - v_from,
          case when v_total > v_from then p_method end, auth.uid())
  returning id into v_sale;
  if v_from > 0 then
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (p_wallet, -v_from, 'consumo', v_sale, auth.uid());
  end if;
  return jsonb_build_object('sale_id', v_sale, 'total', v_total, 'from_wallet', v_from, 'extra', v_total - v_from, 'balance', v_bal - v_from);
end $$;

-- -----------------------------------------------------------------------------
-- RPC: transferencia de entrada (regenera el secreto: el QR viejo muere)
-- -----------------------------------------------------------------------------
create or replace function transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_t tickets; v_to uuid; v_deadline int;
begin
  select * into v_t from tickets where id = p_ticket and owner_id = auth.uid() and status = 'valida' for update;
  if not found then raise exception 'Esta entrada no es tuya o ya no es válida'; end if;
  select (settings->>'transfer_deadline_hours')::int into v_deadline from events where id = v_t.event_id;
  if (select starts_at from events where id = v_t.event_id) - make_interval(hours => v_deadline) < now() then
    raise exception 'Ya pasó el límite para transferir';
  end if;
  if exists (select 1 from blacklist where event_id = v_t.event_id and dni = p_to_dni) then raise exception 'No se puede transferir a esa persona'; end if;
  select id into v_to from profiles where lower(email) = lower(p_to_email);
  update tickets set owner_id = v_to, holder_name = p_to_name, holder_dni = p_to_dni, holder_email = p_to_email,
                     transfers = transfers + 1
   where id = p_ticket;
  update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now() where ticket_id = p_ticket;
  perform private.audit(v_t.event_id, 'entrada.transferir', 'ticket', p_ticket::text, jsonb_build_object('a', p_to_email));
end $$;

-- -----------------------------------------------------------------------------
-- Vistas de reporte (security_invoker: respetan el RLS de quien consulta)
-- -----------------------------------------------------------------------------
create view promoter_stats with (security_invoker = true) as
select o.event_id, o.promoter_id,
       count(*) filter (where o.status = 'pagada')                                   as orders,
       coalesce(sum(o.subtotal) filter (where o.status = 'pagada'), 0)               as revenue,
       coalesce(sum(o.subtotal) filter (where o.status = 'pagada' and o.channel = 'online'), 0)   as online,
       coalesce(sum(o.subtotal) filter (where o.status = 'pagada' and o.channel = 'efectivo'), 0) as cash
  from orders o
 where o.promoter_id is not null
 group by o.event_id, o.promoter_id;

create view sales_by_day with (security_invoker = true) as
select o.event_id, (o.paid_at at time zone 'America/Argentina/Buenos_Aires')::date as day, o.channel,
       sum(oi.quantity * tt.people_per_unit) as people, sum(oi.quantity * oi.unit_price) as amount
  from orders o join order_items oi on oi.order_id = o.id join ticket_types tt on tt.id = oi.ticket_type_id
 where o.status = 'pagada'
 group by 1, 2, 3;

-- Exposición explícita. Operaciones comerciales cerradas hasta validar backend.
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema public, private to anon, authenticated;
grant execute on function private.has_role(uuid, app_role), private.is_owner(uuid), private.visible_promoters(uuid) to anon, authenticated;
grant select on events, ticket_types, batches, bar_products, promoters to anon;
grant select on all tables in schema public to authenticated;
revoke all on ticket_secrets from anon, authenticated;
grant update (name, dni, phone, birth_date, marketing_opt_in) on profiles to authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke create on schema public from public, anon, authenticated;
