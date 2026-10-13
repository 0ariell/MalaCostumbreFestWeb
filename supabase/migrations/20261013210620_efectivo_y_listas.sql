-- APLICADA en Supabase el 13/10/2026 (versión 20261013210620) · venta en efectivo, caja y listas de invitados.
-- Venta en efectivo, caja y listas de invitados (plan maestro etapa 6–7; plan 13 carril Claude).
--
-- Venta en efectivo (cash_sale): la pública cobra en mano y emite la entrada en el momento.
--   · Mismas validaciones que la compra online (nombre, DNI, mail), DNI bloqueado, cupo de tanda,
--     aforo (disparador) y tope de efectivo sin rendir de la pública.
--   · Si el comprador ya tiene cuenta, la entrada queda en su "Mis entradas" al instante.
--     Si no, queda a su nombre y DNI y aparece en su cuenta apenas se registra con ese mail.
--   · Ya no hace falta una función externa para "invitar" al comprador.
-- Caja: receive_cash (la pública rinde) y reconcile_cash (el dueño confirma) quedan habilitadas.
-- Listas: add_guest normaliza el DNI y valida el nombre; remove_guest; la puerta ve la lista y da ingreso.

create or replace function public.cash_sale(p_event uuid, p_ticket_type uuid, p_quantity int, p_buyer jsonb)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid(); v_p promoters; v_batch batches; v_type ticket_types;
  v_owed int; v_amount int; v_order uuid; v_buyer uuid; v_parent uuid; v_owner boolean;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
begin
  v_owner := private.is_owner(p_event);
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido del comprador.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  select * into v_p from promoters where user_id = v_uid and event_id = p_event for update;   -- serializa sus ventas
  if not found and not v_owner then raise exception 'No tenés código de pública. Pedile a un dueño que te lo active.' using errcode = '22023'; end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'Esa persona está bloqueada: no se le puede vender.' using errcode = '42501';
  end if;

  select * into v_type from ticket_types where id = p_ticket_type and event_id = p_event;
  if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_type.max_per_order then raise exception 'Podés vender hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;
  select * into v_batch from batches
   where ticket_type_id = p_ticket_type and sold + reserved < quota
     and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
   order by sort_order limit 1 for update;
  if not found or v_batch.quota - v_batch.sold - v_batch.reserved < p_quantity then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;

  v_amount := v_batch.price * p_quantity;
  if v_p.user_id is not null then
    select coalesce(sum(amount) filter (where kind in ('venta', 'ajuste')), 0) - coalesce(sum(amount) filter (where kind = 'rendicion'), 0)
      into v_owed from cash_ledger where event_id = p_event and promoter_id = v_uid;
    if v_owed + v_amount > v_p.cash_limit then
      raise exception 'Superás tu tope de efectivo sin rendir (%). Rendile a tu organizador primero.', v_p.cash_limit using errcode = '22023';
    end if;
  end if;

  -- Comprador: si ya tiene cuenta, la entrada es suya ya; si no, la reclama al registrarse con ese mail.
  select id into v_buyer from profiles where lower(email) = v_email;
  insert into orders (event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status, subtotal, total, created_by, paid_at)
  values (p_event, coalesce(v_buyer, v_uid), v_name, v_dni, v_email, case when v_p.user_id is not null then v_uid end, 'efectivo', 'pendiente', v_amount, v_amount, v_uid, now())
  returning id into v_order;
  insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values (v_order, v_batch.id, p_ticket_type, p_quantity, v_batch.price, 0);
  update batches set reserved = reserved + p_quantity where id = v_batch.id;
  perform confirm_payment(v_order, null, true);
  if v_buyer is null then
    update tickets set owner_id = null, holder_email = v_email where order_id = v_order;
  end if;

  select parent_id into v_parent from event_roles where user_id = v_uid and event_id = p_event and role = 'rrpp';
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, order_id, by)
  values (p_event, 'venta', v_amount, v_uid, coalesce(v_parent, v_uid), v_order, v_uid);
  perform private.audit(p_event, 'venta.efectivo', 'order', v_order::text, jsonb_build_object('monto', v_amount, 'comprador', v_name));
  return v_order;
end $$;
revoke execute on function public.cash_sale(uuid, uuid, int, jsonb) from public, anon;
grant execute on function public.cash_sale(uuid, uuid, int, jsonb) to authenticated;
revoke execute on function public.receive_cash(uuid, uuid, int) from public, anon;
grant execute on function public.receive_cash(uuid, uuid, int) to authenticated;
revoke execute on function public.reconcile_cash(uuid) from public, anon;
grant execute on function public.reconcile_cash(uuid) to authenticated;

-- Al registrarse: invitaciones del equipo (como antes) + entradas compradas en efectivo con ese mail.
create or replace function private.trg_profile_invitations() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.email is not null then
    perform private.apply_invitations(new.id, new.email);
    update tickets t set owner_id = new.id
      from orders o where o.id = t.order_id and o.channel = 'efectivo'
       and t.owner_id is null and lower(t.holder_email) = lower(new.email);
    update orders set buyer_id = new.id
     where channel = 'efectivo' and lower(buyer_email) = lower(new.email) and buyer_id = created_by and created_by <> new.id;
  end if;
  return null;
end $$;

-- Mis compras (my_bootstrap): una venta en efectivo hecha por mí para otra persona no es "mi compra".
create or replace function public.my_bootstrap(p_event uuid) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select jsonb_build_object(
    'event', (select to_jsonb(e) from events e where e.id = p_event),
    'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from ticket_types t where t.event_id = p_event), '[]'),
    'batches', coalesce((select jsonb_agg(to_jsonb(b) order by b.sort_order) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event), '[]'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('items',
                 coalesce((select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id), '[]')) order by o.created_at)
               from orders o where o.event_id = p_event and o.buyer_id = (select auth.uid())
                 and (o.channel = 'online' or lower(o.buyer_email) = (select lower(email) from profiles where id = (select auth.uid())))), '[]'),
    'tickets', coalesce((select jsonb_agg(to_jsonb(k)) from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid())), '[]'),
    'wallets', coalesce((select jsonb_agg(to_jsonb(w)) from wallets w where w.id in (
                 select k.wallet_id from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid()) and k.wallet_id is not null)), '[]'),
    'secrets', coalesce((select jsonb_object_agg(s.ticket_id, s.secret) from my_ticket_secrets() s), '{}'),
    'roles', coalesce((select jsonb_agg(r.role) from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active), '[]')
  );
$$;

-- Listas de invitados (baja lógica: nada se borra)
alter table guest_list add column if not exists removed_at timestamptz;

create or replace function public.add_guest(p_event uuid, p_name text, p_dni text, p_kind guest_kind)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_p promoters; v_n int; v_id uuid; v_owner boolean := private.is_owner(p_event);
  v_name text := btrim(coalesce(p_name, '')); v_dni text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
begin
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  select * into v_p from promoters where user_id = auth.uid() and event_id = p_event for update;
  if not found and not v_owner then raise exception 'No tenés lista asignada.' using errcode = '42501'; end if;
  if v_p.user_id is not null then
    select count(*) into v_n from guest_list where event_id = p_event and promoter_id = auth.uid() and removed_at is null;
    if v_n >= v_p.guest_quota then raise exception 'Llegaste a tu cupo de % invitados.', v_p.guest_quota using errcode = '22023'; end if;
  end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'Esa persona está bloqueada.' using errcode = '42501';
  end if;
  if exists (select 1 from guest_list where event_id = p_event and dni = v_dni and removed_at is null) then
    raise exception 'Esa persona ya está en una lista.' using errcode = '23505';
  end if;
  -- Si la habían sacado antes, se reactiva (la fila es única por DNI y evento).
  update guest_list set removed_at = null, promoter_id = auth.uid(), name = v_name, kind = p_kind, checked_in_at = null,
         valid_until = case p_kind when 'free' then '01:30' when 'descuento' then '02:00' end,
         discount_pct = case p_kind when 'descuento' then 50 end, created_at = now()
   where event_id = p_event and dni = v_dni and removed_at is not null
  returning id into v_id;
  if v_id is not null then
    perform private.audit(p_event, 'lista.agregar', 'guest', v_id::text, jsonb_build_object('nombre', v_name));
    return v_id;
  end if;
  insert into guest_list (event_id, promoter_id, name, dni, kind, valid_until, discount_pct)
  values (p_event, auth.uid(), v_name, v_dni, p_kind,
          case p_kind when 'free' then '01:30' when 'descuento' then '02:00' end,
          case p_kind when 'descuento' then 50 end)
  returning id into v_id;
  perform private.audit(p_event, 'lista.agregar', 'guest', v_id::text, jsonb_build_object('nombre', v_name));
  return v_id;
end $$;
revoke execute on function public.add_guest(uuid, text, text, guest_kind) from public, anon;
grant execute on function public.add_guest(uuid, text, text, guest_kind) to authenticated;

create or replace function public.remove_guest(p_guest uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_g guest_list;
begin
  select * into v_g from guest_list where id = p_guest for update;
  if not found then raise exception 'Esa persona no está en la lista.' using errcode = '22023'; end if;
  if not (v_g.promoter_id = auth.uid() or private.is_owner(v_g.event_id)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_g.removed_at is not null then return; end if;
  if v_g.checked_in_at is not null then raise exception 'Ya ingresó: no se puede sacar de la lista.' using errcode = '22023'; end if;
  -- Baja lógica (no se borra: queda en el historial y se puede volver a agregar).
  update guest_list set removed_at = now() where id = p_guest;
  perform private.audit(v_g.event_id, 'lista.sacar', 'guest', p_guest::text, jsonb_build_object('nombre', v_g.name));
end $$;
revoke execute on function public.remove_guest(uuid) from public, anon;
grant execute on function public.remove_guest(uuid) to authenticated;

-- Puerta: lista de invitados (también para trabajar sin señal) e ingreso.
create or replace function public.door_guests(p_event uuid)
returns table (guest_id uuid, name text, dni text, kind guest_kind, valid_until text, promoter_name text, checked_in_at timestamptz)
language sql stable security definer set search_path = public, extensions as $$
  select g.id, g.name, g.dni, g.kind, g.valid_until, p.name, g.checked_in_at
    from guest_list g left join profiles p on p.id = g.promoter_id
   where g.event_id = p_event and g.removed_at is null and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;
revoke execute on function public.door_guests(uuid) from public, anon;
grant execute on function public.door_guests(uuid) to authenticated;

create or replace function public.guest_admit(p_guest uuid, p_gate text, p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_g guest_list; v_hhmm text;
begin
  select * into v_g from guest_list where id = p_guest and removed_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_g.event_id, 'puerta') and not private.is_owner(v_g.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_g.checked_in_at is not null then return jsonb_build_object('ok', false, 'reason', 'usada', 'name', v_g.name, 'used_at', v_g.checked_in_at); end if;
  if exists (select 1 from blacklist where event_id = v_g.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_g.dni) then
    return jsonb_build_object('ok', false, 'reason', 'blacklist', 'name', v_g.name);
  end if;
  -- Horario de la lista (la noche cruza la medianoche: después de las 12 del mediodía es "antes").
  v_hhmm := to_char(p_at at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI');
  if v_g.valid_until is not null and v_hhmm < '12:00' and v_hhmm > v_g.valid_until then
    return jsonb_build_object('ok', false, 'reason', 'fuera_de_horario', 'name', v_g.name, 'valid_until', v_g.valid_until);
  end if;
  update guest_list set checked_in_at = p_at where id = p_guest;
  return jsonb_build_object('ok', true, 'name', v_g.name, 'dni', v_g.dni, 'kind', v_g.kind, 'discount_pct', v_g.discount_pct);
end $$;
revoke execute on function public.guest_admit(uuid, text, timestamptz) from public, anon;
grant execute on function public.guest_admit(uuid, text, timestamptz) to authenticated;
