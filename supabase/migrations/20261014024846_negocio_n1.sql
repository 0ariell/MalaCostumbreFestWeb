-- APLICADA en Supabase el 14/10/2026 (versión 20261014024846) · plan 14 N1.
-- Plan 14 · N1: lo necesario para abrir la venta con el negocio real.
--   N1.1 abrir / cerrar / programar la venta desde el panel.
--   N1.2 sectores (común / VIP) con tope propio, tandas gratis con hora límite de ingreso y tope por DNI,
--        consumición por tanda, productos ocultos o solo para regalar.
--   N1.3 pago por transferencia (reserva, aviso del comprador, confirmación del dueño) y compras gratis.
--   N1.4 QR grupal: un QR (el del titular) hace entrar a todo el grupo; saldo compartido.
--   N1.5 pregunta "¿cornudo o infiel?" y su contador público.
-- Sin borrados: columnas nuevas, create or replace y funciones nuevas.

-- ─── Columnas nuevas ────────────────────────────────────────────────────────
alter table public.ticket_types
  add column if not exists sector text not null default 'comun' check (sector in ('comun', 'vip')),
  add column if not exists vip boolean not null default false,
  add column if not exists active boolean not null default true,
  add column if not exists sellable boolean not null default true,
  add column if not exists group_pass boolean not null default true,
  add column if not exists detail text not null default '';
comment on column public.ticket_types.sellable is 'false = no se vende en la web (solo se regala desde Beneficios).';
comment on column public.ticket_types.group_pass is 'true = un QR por compra que hace entrar a todo el grupo.';

alter table public.batches
  add column if not exists free boolean not null default false,
  add column if not exists bar_credit int check (bar_credit >= 0),
  add column if not exists entry_until text check (entry_until ~ '^[0-2][0-9]:[0-5][0-9]$'),
  add column if not exists max_per_dni int check (max_per_dni > 0);
comment on column public.batches.free is 'Tanda gratis: se emite sin pago (el precio guardado no se cobra).';
comment on column public.batches.bar_credit is 'Consumición por unidad de esta tanda (si es null, vale la del tipo de entrada).';
comment on column public.batches.entry_until is 'Hora límite de ingreso de la noche (HH:MM, hora de Argentina). Null = sin límite.';

alter table public.tickets add column if not exists pass_id uuid references public.tickets(id);
create index if not exists tickets_pass on public.tickets (pass_id);
comment on column public.tickets.pass_id is 'Grupo: id de la entrada del titular. El QR del titular hace entrar a todo el grupo.';

alter table public.orders
  add column if not exists pay_method text not null default 'mp' check (pay_method in ('mp', 'transferencia', 'gratis', 'beneficio', 'efectivo')),
  add column if not exists short_code text unique,
  add column if not exists transfer_reported_at timestamptz,
  add column if not exists vibe text check (vibe in ('cornudo', 'infiel'));

-- ─── Utilidades ─────────────────────────────────────────────────────────────
-- Hora límite de la noche: la primera vez que el reloj marca HH:MM después del comienzo del evento.
create or replace function private.night_deadline(p_starts timestamptz, p_hhmm text) returns timestamptz
language plpgsql immutable as $$
declare v_local timestamp; v_d timestamp;
begin
  if p_hhmm is null or p_starts is null then return null; end if;
  v_local := p_starts at time zone 'America/Argentina/Buenos_Aires';
  v_d := date_trunc('day', v_local) + p_hhmm::time;
  if v_d <= v_local then v_d := v_d + interval '1 day'; end if;
  return v_d at time zone 'America/Argentina/Buenos_Aires';
end $$;

create or replace function private.new_short_code() returns text language plpgsql as $$
declare v text;
begin
  loop
    v := 'MC-' || lpad((floor(random() * 100000))::int::text, 5, '0');
    exit when not exists (select 1 from orders where short_code = v);
  end loop;
  return v;
end $$;

-- ─── Aforo por sector (además del aforo total) ──────────────────────────────
create or replace function private.enforce_capacity() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_event uuid; v_sector text; v_cap int; v_sector_cap int; v_used int; v_sector_used int; v_settings jsonb;
begin
  if new.sold + new.reserved <= old.sold + old.reserved then return new; end if;
  select t.event_id, t.sector into v_event, v_sector from ticket_types t where t.id = new.ticket_type_id;
  select capacity, settings into v_cap, v_settings from events where id = v_event for update;
  select coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit), 0),
         coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit) filter (where t.sector = v_sector), 0)
    into v_used, v_sector_used
    from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_event;
  if v_used > v_cap then raise exception 'No quedan lugares: se llegó al aforo del evento.' using errcode = '22023'; end if;
  v_sector_cap := nullif(v_settings->'sector_capacity'->>v_sector, '')::int;
  if v_sector_cap is not null and v_sector_used > v_sector_cap then
    raise exception 'No quedan lugares en %.', case v_sector when 'vip' then 'el VIP' else 'la sala' end using errcode = '22023';
  end if;
  return new;
end $$;

-- ─── Crear la compra ────────────────────────────────────────────────────────
create or replace function public.create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text default null, p_coupon text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_order uuid := gen_random_uuid();
  v_uid uuid := p_user;
  v_ev events;
  v_line record; v_type ticket_types; v_batch batches;
  v_sub int := 0; v_fees int := 0; v_disc int := 0; v_all_free boolean := true; v_need int; v_take int;
  v_promoter uuid; v_coupon coupons;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
  v_vibe text := nullif(p_buyer->>'vibe', '');
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para comprar.' using errcode = '28000'; end if;
  if length(v_name) < 3 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if v_vibe is not null and v_vibe not in ('cornudo', 'infiel') then v_vibe := null; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Elegí al menos una entrada.' using errcode = '22023'; end if;

  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  -- Con la venta cerrada solo compra el equipo (para probar).
  if v_ev.status::text <> 'en_venta' and not (v_ev.status::text in ('borrador', 'pausada') and exists (
       select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.active and r.role <> 'cliente')) then
    raise exception 'La venta no está abierta.' using errcode = '22023';
  end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No podemos procesar esta compra. Escribinos si creés que es un error.' using errcode = '42501';
  end if;
  if (select count(*) from orders where event_id = p_event and buyer_id = v_uid and status = 'pendiente') >= 3 then
    raise exception 'Ya tenés compras sin terminar. Pagalas o esperá a que se liberen.' using errcode = '22023';
  end if;

  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active);

  insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status,
                      subtotal, fees, total, reserved_until, created_by, short_code, vibe)
  values (v_order, p_event, v_uid, v_name, v_dni, v_email, v_promoter, 'online', 'pendiente',
          0, 0, 0, now() + make_interval(mins => coalesce((v_ev.settings->>'reservation_minutes')::int, 15)), v_uid,
          private.new_short_code(), v_vibe);

  for v_line in
    select (x->>'ticket_type_id')::uuid as type_id, sum((x->>'quantity')::numeric) as qty
      from jsonb_array_elements(p_items) x group by 1
  loop
    if v_line.qty is null or v_line.qty <> trunc(v_line.qty) or v_line.qty < 1 then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_type from ticket_types where id = v_line.type_id and event_id = p_event and active and sellable;
    if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
    if v_line.qty > v_type.max_per_order then raise exception 'Podés comprar hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;

    -- Se toma de la tanda actual y, si no alcanza, se completa con las siguientes (las gratis no se mezclan).
    v_need := v_line.qty::int;
    for v_batch in select * from batches
       where ticket_type_id = v_type.id and sold + reserved < quota
         and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
       order by sort_order for update
    loop
      exit when v_need = 0;
      if v_batch.free then
        -- Tanda gratis: tope por persona (DNI y cuenta), contando compras pendientes y pagadas.
        if v_need > coalesce(v_batch.max_per_dni, 1) or coalesce((
             select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
              where i.batch_id = v_batch.id and o.status in ('pendiente', 'pagada')
                and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + v_need > coalesce(v_batch.max_per_dni, 1) then
          raise exception 'El QR gratis es uno por persona y ya tenés el tuyo.' using errcode = '22023';
        end if;
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        if v_take < v_need then raise exception 'Quedan % QR gratis.', v_take using errcode = '22023'; end if;
      else
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        v_all_free := false;
      end if;
      update batches set reserved = reserved + v_take where id = v_batch.id;
      insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee)
      values (v_order, v_batch.id, v_type.id, v_take,
              case when v_batch.free then 0 else v_batch.price end, case when v_batch.free then 0 else v_batch.service_fee end);
      if not v_batch.free then
        v_sub  := v_sub  + v_batch.price * v_take;
        v_fees := v_fees + v_batch.service_fee * v_take;
      end if;
      v_need := v_need - v_take;
      exit when v_batch.free;
    end loop;
    if v_need = v_line.qty then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;
    if v_need > 0 then raise exception 'Quedan % de %.', v_line.qty - v_need, v_type.name using errcode = '22023'; end if;
  end loop;

  if p_coupon is not null and btrim(p_coupon) <> '' then
    select * into v_coupon from coupons where event_id = p_event and lower(code) = lower(btrim(p_coupon)) and active and uses < max_uses for update;
    if not found then raise exception 'El cupón no es válido o ya se usó.' using errcode = '22023'; end if;
    v_disc := case when v_coupon.kind = 'porcentaje' then (v_sub * least(v_coupon.value, 100)) / 100 else least(v_coupon.value, v_sub) end;
    update orders set coupon_code = v_coupon.code where id = v_order;
  end if;

  update orders set subtotal = v_sub - v_disc, fees = v_fees, total = v_sub - v_disc + v_fees,
                    pay_method = case when v_all_free then 'gratis' else pay_method end
   where id = v_order;
  if (select total from orders where id = v_order) <= 0 and not v_all_free then raise exception 'El total tiene que ser mayor a 0.' using errcode = '22023'; end if;
  return v_order;
end $$;
revoke execute on function public.create_order_for(uuid, uuid, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.create_order_for(uuid, uuid, jsonb, jsonb, text, text) to service_role;

-- ─── Emitir las entradas al confirmar el pago ───────────────────────────────
create or replace function public.confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_t ticket_types; v_b batches; v_w uuid; v_shared uuid; v_leader uuid; v_id uuid;
        v_credit int; v_people int; n int; m int; v_first text; v_tid uuid;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if v_o.status = 'pagada' then return; end if;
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
  v_first := split_part(v_o.buyer_name, ' ', 1);

  -- Un grupo por tipo de entrada en la compra (aunque mezcle tandas): un QR y un saldo.
  for v_tid in select distinct ticket_type_id from order_items where order_id = p_order loop
    select * into v_t from ticket_types where id = v_tid;
    v_shared := null; v_leader := null; n := 0;
    select coalesce(sum(i.quantity * coalesce(b.bar_credit, v_t.bar_credit)), 0), sum(i.quantity * v_t.people_per_unit)
      into v_credit, v_people
      from order_items i join batches b on b.id = i.batch_id where i.order_id = p_order and i.ticket_type_id = v_tid;
    -- Saldo compartido: grupos y mesas (consumición por unidad × unidades).
    if v_credit > 0 and (v_t.group_pass or v_t.kind = 'mesa') then
      insert into wallets (event_id, label, initial, balance)
      values (v_o.event_id, case when v_t.kind = 'mesa' then v_t.name || ' · ' || v_o.buyer_name else v_o.buyer_name end, v_credit, v_credit)
      returning id into v_shared;
    end if;
    for v_i in select * from order_items where order_id = p_order and ticket_type_id = v_tid order by batch_id loop
      select * into v_b from batches where id = v_i.batch_id;
      for m in 1 .. v_i.quantity * v_t.people_per_unit loop
        n := n + 1;
        v_id := gen_random_uuid();
        if v_t.group_pass then
          if n = 1 then v_leader := v_id; end if;
        else
          v_leader := v_id;
        end if;
        v_w := v_shared;
        if v_w is null and coalesce(v_b.bar_credit, v_t.bar_credit) > 0 then
          insert into wallets (event_id, label, initial, balance)
          values (v_o.event_id, v_o.buyer_name, coalesce(v_b.bar_credit, v_t.bar_credit), coalesce(v_b.bar_credit, v_t.bar_credit))
          returning id into v_w;
        end if;
        insert into tickets (id, order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email,
                             wallet_id, seat_role, promoter_id, pass_id)
        values (v_id, p_order, v_o.event_id, v_t.id, v_i.batch_id, v_o.buyer_id,
                case when n > 1 and (v_t.group_pass or v_t.kind = 'mesa') then 'Acompañante ' || (n - 1) || ' de ' || v_first else v_o.buyer_name end,
                case when n > 1 and (v_t.group_pass or v_t.kind = 'mesa') then '—' else v_o.buyer_dni end,
                v_o.buyer_email, v_w,
                case when v_t.kind = 'mesa' or (v_t.group_pass and v_people > 1) then case when n = 1 then 'titular' else 'invitado' end end,
                v_o.promoter_id, v_leader);
      end loop;
    end loop;
  end loop;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, null, 'orden.pagada', 'order', p_order::text, jsonb_build_object('pago', p_mp_payment_id, 'total', v_o.total, 'medio', v_o.pay_method));
end $$;
revoke execute on function public.confirm_payment(uuid, text, boolean) from public, anon, authenticated;

-- Compra gratis (total 0): se confirma en el momento, sin Mercado Pago. Solo desde crear-pago.
create or replace function public.confirm_free_order(p_order uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders;
begin
  select * into v_o from orders where id = p_order for update;
  if not found or v_o.status <> 'pendiente' or v_o.total <> 0 or v_o.pay_method <> 'gratis' then
    raise exception 'Esta compra no es gratis.' using errcode = '22023';
  end if;
  perform confirm_payment(p_order, 'GRATIS-' || v_o.short_code, true);
end $$;
revoke execute on function public.confirm_free_order(uuid) from public, anon, authenticated;
grant execute on function public.confirm_free_order(uuid) to service_role;

-- ─── Transferencia bancaria ─────────────────────────────────────────────────
-- crear-pago la marca como transferencia y le da más tiempo de reserva (por defecto 2 horas).
create or replace function public.set_order_transfer(p_order uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_s jsonb;
begin
  select * into v_o from orders where id = p_order and status = 'pendiente' for update;
  if not found then raise exception 'Compra inexistente.' using errcode = '22023'; end if;
  select settings into v_s from events where id = v_o.event_id;
  if coalesce(v_s->>'transfer_alias', '') = '' then raise exception 'El pago por transferencia todavía no está habilitado.' using errcode = '22023'; end if;
  update orders set pay_method = 'transferencia',
         reserved_until = now() + make_interval(mins => coalesce((v_s->>'transfer_reservation_minutes')::int, 120))
   where id = p_order returning * into v_o;
  return jsonb_build_object('code', v_o.short_code, 'total', v_o.total, 'reserved_until', v_o.reserved_until,
    'alias', v_s->>'transfer_alias', 'holder', v_s->>'transfer_holder', 'bank', v_s->>'transfer_bank', 'cbu', v_s->>'transfer_cbu');
end $$;
revoke execute on function public.set_order_transfer(uuid) from public, anon, authenticated;
grant execute on function public.set_order_transfer(uuid) to service_role;

-- El comprador avisa "ya transferí": la reserva deja de vencer sola hasta que un dueño la revise.
create or replace function public.report_transfer(p_order uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  update orders set transfer_reported_at = now()
   where id = p_order and buyer_id = auth.uid() and pay_method = 'transferencia' and status = 'pendiente';
  if not found then raise exception 'No encontramos esa compra pendiente.' using errcode = '22023'; end if;
end $$;
revoke execute on function public.report_transfer(uuid) from public, anon;
grant execute on function public.report_transfer(uuid) to authenticated;

-- Un dueño confirma que la plata llegó: se emiten las entradas (aunque la reserva haya vencido, si hay lugar).
create or replace function public.confirm_transfer(p_order uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_r text;
begin
  select * into v_o from orders where id = p_order;
  if not found or v_o.pay_method <> 'transferencia' then raise exception 'No es una compra por transferencia.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede confirmar transferencias.' using errcode = '42501'; end if;
  v_r := confirm_mp_payment(p_order, 'TR-' || v_o.short_code, 'approved', v_o.total, 'ARS');
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'transferencia.confirmada', 'orders', p_order::text, jsonb_build_object('resultado', v_r, 'total', v_o.total));
  return v_r;
end $$;
revoke execute on function public.confirm_transfer(uuid) from public, anon;
grant execute on function public.confirm_transfer(uuid) to authenticated;

create or replace function public.reject_transfer(p_order uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders;
begin
  select * into v_o from orders where id = p_order;
  if not found or v_o.pay_method <> 'transferencia' then raise exception 'No es una compra por transferencia.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede rechazar transferencias.' using errcode = '42501'; end if;
  if v_o.status = 'pendiente' then perform confirm_payment(p_order, null, false); end if;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'transferencia.rechazada', 'orders', p_order::text, '{}'::jsonb);
end $$;
revoke execute on function public.reject_transfer(uuid) from public, anon;
grant execute on function public.reject_transfer(uuid) to authenticated;

-- ─── Abrir / cerrar / programar la venta ────────────────────────────────────
create or replace function public.set_sale_status(p_event uuid, p_status text, p_opens_at timestamptz default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede abrir o cerrar la venta.' using errcode = '42501'; end if;
  if p_status = 'en_venta' then
    update events set status = 'en_venta', settings = settings - 'sale_opens_at' where id = p_event;
  elsif p_status = 'pausada' then
    update events set status = 'pausada', settings = settings - 'sale_opens_at' where id = p_event;
  elsif p_status = 'programada' then
    if p_opens_at is null or p_opens_at <= now() then raise exception 'Elegí un día y hora que no haya pasado.' using errcode = '22023'; end if;
    update events set settings = settings || jsonb_build_object('sale_opens_at', p_opens_at) where id = p_event;
  else
    raise exception 'Estado inválido.' using errcode = '22023';
  end if;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'venta.' || p_status, 'event', p_event::text, jsonb_build_object('abre', p_opens_at));
end $$;
revoke execute on function public.set_sale_status(uuid, text, timestamptz) from public, anon;
grant execute on function public.set_sale_status(uuid, text, timestamptz) to authenticated;

-- Corre cada minuto (pg_cron "liberar-reservas"): libera reservas vencidas y abre la venta programada.
-- Las transferencias que el comprador ya avisó no vencen solas: las revisa un dueño.
create or replace function public.expire_reservations() returns int
language plpgsql security definer set search_path = public, extensions as $$
declare v_o record; n int := 0;
begin
  for v_o in select id from orders where status = 'pendiente' and reserved_until < now()
               and not (pay_method = 'transferencia' and transfer_reported_at is not null)
             for update skip locked loop
    perform confirm_payment(v_o.id, null, false);
    n := n + 1;
  end loop;
  update events set status = 'en_venta', settings = settings - 'sale_opens_at'
   where status::text in ('borrador', 'pausada') and (settings->>'sale_opens_at')::timestamptz <= now();
  return n;
end $$;

-- ─── Puerta: hora límite y grupos ───────────────────────────────────────────
create or replace function public.check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean default false, p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_t tickets; v_bal int; v_deadline timestamptz; v_vip boolean;
begin
  select * into v_t from tickets where id = p_ticket for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_t.event_id, 'puerta') and not private.is_owner(v_t.event_id) then raise exception 'Sin permiso'; end if;
  if v_t.status = 'anulada' then return jsonb_build_object('ok', false, 'reason', 'anulada'); end if;
  if v_t.status = 'usada' then return jsonb_build_object('ok', false, 'reason', 'usada', 'used_at', v_t.used_at, 'name', v_t.holder_name); end if;
  if exists (select 1 from blacklist where event_id = v_t.event_id and dni = v_t.holder_dni) then
    return jsonb_build_object('ok', false, 'reason', 'blacklist', 'name', v_t.holder_name);
  end if;
  select private.night_deadline(e.starts_at, b.entry_until), tt.vip into v_deadline, v_vip
    from batches b join events e on e.id = v_t.event_id join ticket_types tt on tt.id = v_t.ticket_type_id where b.id = v_t.batch_id;
  if v_deadline is not null and p_at > v_deadline then
    return jsonb_build_object('ok', false, 'reason', 'horario', 'name', v_t.holder_name, 'deadline', v_deadline);
  end if;
  update tickets set status = 'usada', used_at = p_at where id = p_ticket;
  insert into checkins (event_id, ticket_id, direction, gate, device_id, scanned_by, at, offline)
  values (v_t.event_id, p_ticket, 'in', p_gate, p_device, auth.uid(), p_at, p_offline);
  select balance into v_bal from wallets where id = v_t.wallet_id;
  return jsonb_build_object('ok', true, 'name', v_t.holder_name, 'dni', v_t.holder_dni, 'wallet_balance', v_bal, 'vip', coalesce(v_vip, false));
end $$;

-- Verifica la firma y la ventana de tiempo de un QR. Devuelve el id de la entrada o el motivo del rechazo.
create or replace function private.qr_verify(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare parts text[] := string_to_array(btrim(coalesce(p_token, '')), '.'); v_id uuid; v_key text; v_event uuid;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'MC1' then return jsonb_build_object('ok', false, 'reason', 'formato'); end if;
  begin v_id := parts[2]::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'formato'); end;
  select t.event_id, private.qr_key(s.secret) into v_event, v_key from tickets t join ticket_secrets s on s.ticket_id = t.id where t.id = v_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if left(encode(extensions.hmac(v_id::text || '.' || parts[3], v_key, 'sha256'), 'hex'), 12) <> lower(parts[4]) then
    return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
  end if;
  if parts[3] <> 'S' and (parts[3] !~ '^[0-9]+$' or abs(parts[3]::bigint - floor(extract(epoch from now()) / 30)) > 1) then
    return jsonb_build_object('ok', false, 'reason', 'vencido');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'event', v_event, 'fijo', parts[3] = 'S');
end $$;

-- Grupo: cuántos son, cuántos entraron. Con p_count, hace entrar a esa cantidad (los primeros sin usar).
create or replace function private.pass_enter(p_pass uuid, p_count int, p_gate text, p_device text, p_offline boolean, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_l tickets; v_size int; v_used int; v_left int; v_k int := 0; v_m record; v_r jsonb; v_type text; v_vip boolean; v_last timestamptz;
begin
  select * into v_l from tickets where id = p_pass;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_l.event_id, 'puerta') and not private.is_owner(v_l.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select count(*) filter (where status <> 'anulada'), count(*) filter (where status = 'usada'), count(*) filter (where status = 'valida'), max(used_at)
    into v_size, v_used, v_left, v_last from tickets where pass_id = p_pass;
  select tt.name, tt.vip into v_type, v_vip from ticket_types tt where tt.id = v_l.ticket_type_id;
  if v_size = 0 then return jsonb_build_object('ok', false, 'reason', 'anulada'); end if;
  if exists (select 1 from blacklist where event_id = v_l.event_id and dni = v_l.holder_dni) then
    return jsonb_build_object('ok', false, 'reason', 'blacklist', 'name', v_l.holder_name);
  end if;
  if v_left = 0 then return jsonb_build_object('ok', false, 'reason', 'usada', 'name', v_l.holder_name, 'used_at', v_last, 'size', v_size); end if;
  if p_count is null then
    return jsonb_build_object('ok', true, 'pending', true, 'group', true, 'pass_id', p_pass, 'name', v_l.holder_name, 'dni', v_l.holder_dni,
                              'size', v_size, 'used', v_used, 'remaining', v_left, 'type', v_type, 'vip', coalesce(v_vip, false));
  end if;
  for v_m in select id from tickets where pass_id = p_pass and status = 'valida' order by (id = p_pass) desc, id limit greatest(p_count, 1) loop
    v_r := check_in(v_m.id, p_gate, p_device, p_offline, p_at);
    if not (v_r->>'ok')::boolean then return v_r; end if;   -- horario, etc.
    v_k := v_k + 1;
  end loop;
  return jsonb_build_object('ok', true, 'group', true, 'pass_id', p_pass, 'name', v_l.holder_name, 'dni', v_l.holder_dni, 'admitted', v_k,
                            'size', v_size, 'used', v_used + v_k, 'remaining', v_left - v_k, 'type', v_type, 'vip', coalesce(v_vip, false));
end $$;

-- Escaneo con señal. Entrada sola: entra. Titular de un grupo: sin p_count devuelve el grupo para elegir cuántos entran.
create or replace function public.pass_check(p_token text, p_gate text, p_device text, p_count int default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_t tickets; v_size int;
begin
  v := private.qr_verify(p_token);
  if not (v->>'ok')::boolean then return v; end if;
  if not private.has_role((v->>'event')::uuid, 'puerta') and not private.is_owner((v->>'event')::uuid) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_t from tickets where id = (v->>'id')::uuid;
  select count(*) into v_size from tickets where pass_id = v_t.id;
  if v_t.pass_id = v_t.id and v_size > 1 then
    return private.pass_enter(v_t.id, p_count, p_gate, p_device, false, now()) || jsonb_build_object('fijo', (v->>'fijo')::boolean);
  end if;
  return check_in(v_t.id, p_gate, p_device, false, now()) || jsonb_build_object('fijo', (v->>'fijo')::boolean);
end $$;
revoke execute on function public.pass_check(text, text, text, int) from public, anon;
grant execute on function public.pass_check(text, text, text, int) to authenticated;

-- Ingreso manual de un grupo (búsqueda por DNI o nombre del titular).
create or replace function public.pass_admit(p_pass uuid, p_count int, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  return private.pass_enter(p_pass, p_count, p_gate, p_device, false, now()) || jsonb_build_object('manual', true);
end $$;
revoke execute on function public.pass_admit(uuid, int, text, text) from public, anon;
grant execute on function public.pass_admit(uuid, int, text, text) to authenticated;

-- Lista para la puerta sin señal, con grupo, VIP y hora límite.
create or replace function public.door_list_v2(p_event uuid)
returns table (ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status ticket_status,
               blocked boolean, verify_key text, used_at timestamptz, vip boolean, deadline timestamptz)
language sql stable security definer set search_path = public, extensions as $$
  select t.id, coalesce(t.pass_id, t.id), t.holder_name, t.holder_dni, tt.name, t.status,
         exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni),
         private.qr_key(s.secret), t.used_at, tt.vip, private.night_deadline(e.starts_at, bt.entry_until)
    from tickets t
    join ticket_secrets s on s.ticket_id = t.id
    join ticket_types tt on tt.id = t.ticket_type_id
    join batches bt on bt.id = t.batch_id
    join events e on e.id = t.event_id
   where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;
revoke execute on function public.door_list_v2(uuid) from public, anon;
grant execute on function public.door_list_v2(uuid) to authenticated;

-- ─── Transferir: un grupo se pasa entero; repartir pasa una parte a otra persona ────
create or replace function public.transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_t tickets; v_to uuid; v_deadline int; v_starts timestamptz;
  v_name text := btrim(coalesce(p_to_name, ''));
  v_dni text := regexp_replace(coalesce(p_to_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_to_email, '')));
begin
  select * into v_t from tickets where id = p_ticket and owner_id = auth.uid() and status = 'valida' for update;
  if not found then raise exception 'Esta entrada no es tuya o ya no es válida.' using errcode = '42501'; end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido de la otra persona.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if v_email = lower((select email from profiles where id = auth.uid())) then raise exception 'Esa entrada ya es tuya.' using errcode = '22023'; end if;
  select coalesce((settings->>'transfer_deadline_hours')::int, 24), starts_at into v_deadline, v_starts from events where id = v_t.event_id;
  if v_starts - make_interval(hours => v_deadline) < now() then
    raise exception 'Ya pasó el límite para transferir (% horas antes de la fiesta).', v_deadline using errcode = '22023';
  end if;
  if exists (select 1 from blacklist where event_id = v_t.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No se puede transferir a esa persona.' using errcode = '42501';
  end if;
  select id into v_to from profiles where lower(email) = v_email;
  if v_t.pass_id = v_t.id then
    -- Titular: se pasa el grupo entero (los que todavía no entraron).
    update tickets set owner_id = v_to, holder_email = v_email where pass_id = p_ticket and status = 'valida';
    update tickets set holder_name = v_name, holder_dni = v_dni, transfers = transfers + 1 where id = p_ticket;
    update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now()
     where ticket_id in (select id from tickets where pass_id = p_ticket);
  else
    update tickets set owner_id = v_to, holder_name = v_name, holder_dni = v_dni, holder_email = v_email, transfers = transfers + 1, pass_id = id
     where id = p_ticket;
    update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now() where ticket_id = p_ticket;
  end if;
  perform private.audit(v_t.event_id, 'entrada.transferir', 'ticket', p_ticket::text, jsonb_build_object('a', v_name));
end $$;
revoke execute on function public.transfer_ticket(uuid, text, text, text) from public, anon;
grant execute on function public.transfer_ticket(uuid, text, text, text) to authenticated;

-- Repartir: separa N lugares del grupo (que no entraron) y se los pasa a otra persona con su propio QR.
-- El saldo de consumición queda en el grupo original.
create or replace function public.split_pass(p_pass uuid, p_count int, p_to_email text, p_to_name text, p_to_dni text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_l tickets; v_left int; v_new uuid; v_ids uuid[]; v_to uuid;
  v_name text := btrim(coalesce(p_to_name, ''));
  v_dni text := regexp_replace(coalesce(p_to_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_to_email, '')));
begin
  select * into v_l from tickets where id = p_pass and pass_id = p_pass and owner_id = auth.uid() for update;
  if not found then raise exception 'Este grupo no es tuyo.' using errcode = '42501'; end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido de la otra persona.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if exists (select 1 from blacklist where event_id = v_l.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No se puede pasar a esa persona.' using errcode = '42501';
  end if;
  select array_agg(id order by id) into v_ids from (
    select id from tickets where pass_id = p_pass and id <> p_pass and status = 'valida' order by id limit greatest(p_count, 0)) x;
  v_left := coalesce(array_length(v_ids, 1), 0);
  if p_count < 1 or v_left < p_count then raise exception 'Quedan % lugares para repartir.', v_left using errcode = '22023'; end if;
  v_new := v_ids[1];
  select id into v_to from profiles where lower(email) = v_email;
  update tickets set pass_id = v_new, owner_id = v_to, holder_email = v_email, wallet_id = null, seat_role = null,
         holder_name = case when id = v_new then v_name else 'Acompañante de ' || split_part(v_name, ' ', 1) end,
         holder_dni = case when id = v_new then v_dni else '—' end
   where id = any(v_ids);
  update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now() where ticket_id = any(v_ids);
  perform private.audit(v_l.event_id, 'grupo.repartir', 'ticket', p_pass::text, jsonb_build_object('a', v_name, 'cantidad', p_count));
  return v_new;
end $$;
revoke execute on function public.split_pass(uuid, int, text, text, text) from public, anon;
grant execute on function public.split_pass(uuid, int, text, text, text) to authenticated;

-- ─── ¿Cornudo o infiel? Contador público (solo totales) ─────────────────────
create or replace function public.vibe_counts(p_event uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cornudo', count(*) filter (where vibe = 'cornudo'),
    'infiel', count(*) filter (where vibe = 'infiel'))
  from orders where event_id = p_event and status = 'pagada';
$$;
revoke execute on function public.vibe_counts(uuid) from public;
grant execute on function public.vibe_counts(uuid) to anon, authenticated;

-- ─── Entradas, mesas y vouchers: sin efectivo (solo Mercado Pago o transferencia) ──
revoke execute on function public.cash_sale(uuid, uuid, int, jsonb) from authenticated;

-- Las entradas que ya existían quedan cada una como su propio grupo de 1.
update public.tickets set pass_id = id where pass_id is null;
