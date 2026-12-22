-- El bus (decisión 022): un pasaje no es una entrada. Se vende igual que las entradas (tanda, cupo, Mercado Pago, QR) pero:
--  · no ocupa lugar en el aforo (su tope es el cupo de asientos), no cuenta como persona vendida ni adentro;
--  · no suma para los objetivos ni los premios de las públicas;
--  · en la puerta NO pasa ('es_bus'); se controla con la puerta llamada "Bus", que a su vez rechaza las entradas ('no_es_bus').
-- Es un sector nuevo de `ticket_types`: 'bus'. Mientras una fecha no tenga ninguno, nada cambia. No toca datos.
--
-- Volver atrás, en este orden: (1) ocultar y apagar "Se vende" en los tipos 'bus'. Si alguno ya tiene filas en order_items o
-- benefits (aunque la compra esté pendiente o vencida) NO volver: sus QR pasarían por la puerta. (2) Recrear con CREATE OR REPLACE las funciones de abajo desde su versión anterior: door_list_v2, door_list_v3
-- y mail_pass en 20261211100000_qr_firmados.sql; owner_dashboard en 20261205200000_owner_dashboard.sql; promoter_board en
-- 20261222010000_premio_por_promo.sql; my_events en el baseline más el parche de 20261205100000_borrar_fecha_con_ventas.sql; el
-- resto en 00000000000000_baseline.sql. (3) Volver la web a door_list_v3 y recién ahí borrar door_list_v4 y create_bus_with_batch.
-- (4) Borrar el disparador ticket_types_guard_bus, private.guard_bus_sector y private.wrong_place. (5) La restricción de
-- sector queda ampliada (mientras exista un tipo 'bus' no se puede achicar, y sola no hace nada).

alter table public.ticket_types drop constraint ticket_types_sector_check;
alter table public.ticket_types add constraint ticket_types_sector_check check (sector = any (array['comun'::text, 'vip'::text, 'bus'::text]));

-- Con ventas hechas, un pasaje no se puede volver entrada (su QR pasaría por la puerta) ni al revés.
create function private.guard_bus_sector() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.sector = 'bus') <> (old.sector = 'bus')
     and (exists (select 1 from public.batches b where b.ticket_type_id = new.id and b.sold + b.reserved > 0)
       -- Una reserva vencida puede revivir si el pago llega tarde, y un regalo sin canjear todavía no figura vendido.
       or exists (select 1 from public.order_items i where i.ticket_type_id = new.id)
       or exists (select 1 from public.benefits b where b.ticket_type_id = new.id)) then
    raise exception 'Ya tiene ventas: no se puede pasar de bus a entrada ni al revés. Creá una nueva.' using errcode = '22023';
  end if;
  -- Un pasaje no lleva sello, consumo, comisión ni seña: si venía de una mesa o un voucher, se limpian.
  if new.sector = 'bus' and old.sector <> 'bus' then
    new.kind := 'general'; new.vip := false; new.bar_credit := 0; new.commission_pct := null; new.allow_deposit := false; new.people_per_unit := 1;
    update public.batches set bar_credit = null where ticket_type_id = new.id and bar_credit is not null;
  end if;
  return new;
end $$;
revoke all on function private.guard_bus_sector() from public;
create trigger ticket_types_guard_bus before update of sector on public.ticket_types for each row execute function private.guard_bus_sector();

-- ¿Este QR es para otro lugar? null: está bien acá.
create function private.wrong_place(p_type uuid, p_gate text) returns text language sql stable security definer set search_path = '' as $$
  select case when t.sector = 'bus' and lower(btrim(coalesce(p_gate, ''))) <> 'bus' then 'es_bus'
              when t.sector <> 'bus' and lower(btrim(coalesce(p_gate, ''))) = 'bus' then 'no_es_bus' end
    from public.ticket_types t where t.id = p_type
$$;
revoke all on function private.wrong_place(uuid, text) from public;

CREATE OR REPLACE FUNCTION private.enforce_capacity() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_event uuid; v_sector text; v_cap int; v_sector_cap int; v_used int; v_sector_used int; v_settings jsonb;
begin
  if new.sold + new.reserved <= old.sold + old.reserved then return new; end if;
  select t.event_id, t.sector into v_event, v_sector from ticket_types t where t.id = new.ticket_type_id;
  -- El bus no ocupa lugar en la fiesta: su único tope es el cupo de asientos de la tanda.
  if v_sector = 'bus' then return new; end if;
  select capacity, settings into v_cap, v_settings from events where id = v_event for update;
  select coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit), 0),
         coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit) filter (where t.sector = v_sector), 0)
    into v_used, v_sector_used
    from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_event and t.sector <> 'bus';
  if v_used > v_cap then raise exception 'No quedan lugares: se llegó al aforo del evento.' using errcode = '22023'; end if;
  v_sector_cap := nullif(v_settings->'sector_capacity'->>v_sector, '')::int;
  if v_sector_cap is not null and v_sector_used > v_sector_cap then
    raise exception 'No quedan lugares en %.', case v_sector when 'vip' then 'el VIP' else 'la sala' end using errcode = '22023';
  end if;
  return new;
end $$;

CREATE OR REPLACE FUNCTION public.event_sale_offer(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  with event as (
    select e.* from public.events e
    where e.id = p_event and not e.is_sandbox
      and e.status in ('en_venta', 'pausada', 'agotado')
      and (e.settings->>'web_hidden') is distinct from 'true'
      and coalesce(private.public_wait_until(e.settings) <= now(), true)
  ), occupancy as (
    select coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit), 0) as total,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'vip'), 0) as vip,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'comun'), 0) as common
    from event e join public.ticket_types t on t.event_id = e.id join public.batches b on b.ticket_type_id = t.id
    where t.sector <> 'bus'
  ), rows as (
    select t.id as type_id, b.id as batch_id, b.price, b.service_fee, b.free,
      case when b.id is null or e.status <> 'en_venta' or now() >= private.event_end(e.starts_at, e.ends_at) then 0
      else greatest(0, least(t.max_per_order, b.quota - b.sold - b.reserved,
        case when t.sector = 'bus' then t.max_per_order else floor((e.capacity - o.total) / greatest(1, t.people_per_unit)) end,
        case when t.sector = 'bus' then t.max_per_order else floor((coalesce(nullif(e.settings->'sector_capacity'->>t.sector, '')::numeric, e.capacity)
          - case when t.sector = 'vip' then o.vip else o.common end) / greatest(1, t.people_per_unit)) end,
        case when b.free then coalesce(b.max_per_dni, 1) else t.max_per_order end)) end as max_units,
      case when now() >= private.event_end(e.starts_at, e.ends_at) then 'finalizada'
        when e.status = 'pausada' then 'pausada'
        when e.status = 'agotado' or t.sold_outside then 'agotada'
        when b.id is null then 'sin_tanda' end as reason
    from event e cross join occupancy o join public.ticket_types t on t.event_id = e.id
    left join lateral (
      select * from public.batches b
      where b.ticket_type_id = t.id and not t.sold_outside
        and b.quota > b.sold + b.reserved
        and (b.opens_at is null or b.opens_at <= now())
        and (b.closes_at is null or b.closes_at > now())
      order by b.sort_order, b.id limit 1
    ) b on true
    where t.active and t.sellable and t.archived_at is null
  )
  select case when not exists (select 1 from event) then null
    else coalesce((select jsonb_agg(jsonb_build_object(
      'typeId', type_id, 'batchId', batch_id, 'maxUnits', max_units,
      'price', case when free then 0 else price end,
      'fee', case when free then 0 else service_fee end,
      'reason', coalesce(reason, case when max_units = 0 then 'sin_cupo' end)
    ) order by type_id) from rows), '[]'::jsonb)
  end
$$;

CREATE OR REPLACE FUNCTION public.check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean DEFAULT false, p_at timestamp with time zone DEFAULT now()) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_t tickets; v_place text; v_bal int; v_deadline timestamptz; v_vip boolean; v_due int;
begin
  select * into v_t from tickets where id=p_ticket for update;
  if not found then return jsonb_build_object('ok',false,'reason','no_existe'); end if;
  if not private.has_role(v_t.event_id,'puerta') and not private.is_owner(v_t.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  v_place := private.wrong_place(v_t.ticket_type_id, p_gate);
  if v_place is not null then return jsonb_build_object('ok',false,'reason',v_place,'name',v_t.holder_name); end if;
  if v_t.status='anulada' then return jsonb_build_object('ok',false,'reason','anulada'); end if;
  if v_t.status='usada' then return jsonb_build_object('ok',false,'reason','usada','used_at',v_t.used_at,'name',v_t.holder_name); end if;
  if exists(select 1 from blacklist where event_id=v_t.event_id and dni=v_t.holder_dni) then
    return jsonb_build_object('ok',false,'reason','blacklist','name',v_t.holder_name);
  end if;
  select private.night_deadline(e.starts_at,b.entry_until),tt.vip into v_deadline,v_vip
    from batches b join events e on e.id=v_t.event_id join ticket_types tt on tt.id=v_t.ticket_type_id where b.id=v_t.batch_id;
  if v_deadline is not null and p_at>v_deadline then
    return jsonb_build_object('ok',false,'reason','horario','name',v_t.holder_name,'deadline',v_deadline);
  end if;
  update tickets set status='usada',used_at=p_at where id=p_ticket;
  insert into checkins(event_id,ticket_id,direction,gate,device_id,scanned_by,at,offline)
    values(v_t.event_id,p_ticket,'in',p_gate,p_device,auth.uid(),p_at,p_offline);
  select balance into v_bal from wallets where id=v_t.wallet_id;
  select greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid) into v_due from orders o where o.id=v_t.order_id;
  return jsonb_build_object('ok',true,'name',v_t.holder_name,'dni',v_t.holder_dni,'wallet_balance',v_bal,
    'vip',coalesce(v_vip,false),'balance_due',coalesce(v_due,0));
end $$;

CREATE OR REPLACE FUNCTION private.pass_enter(p_pass uuid, p_count integer, p_gate text, p_device text, p_offline boolean, p_at timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  v_l tickets;
  v_size int;
  v_used int;
  v_left int;
  v_k int := 0;
  v_m record;
  v_r jsonb;
  v_type text;
  v_vip boolean;
  v_last timestamptz;
  v_admissions jsonb := '[]'::jsonb;
  v_place text;
begin
  select * into v_l from tickets where id = p_pass for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_l.event_id, 'puerta') and not private.is_owner(v_l.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  v_place := private.wrong_place(v_l.ticket_type_id, p_gate);
  if v_place is not null then return jsonb_build_object('ok', false, 'reason', v_place, 'name', v_l.holder_name); end if;

  -- Luego del titular se bloquean los miembros en un orden estable. Así el
  -- recuento y la selección se hacen sobre el estado que realmente se va a usar.
  perform 1 from tickets where pass_id = p_pass order by id for update;
  select count(*) filter (where status <> 'anulada'), count(*) filter (where status = 'usada'),
         count(*) filter (where status = 'valida'), max(used_at)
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
  for v_m in select id from tickets where pass_id = p_pass and status = 'valida'
             order by (id = p_pass) desc, id limit greatest(p_count, 1) loop
    v_r := check_in(v_m.id, p_gate, p_device, p_offline, p_at);
    if not (v_r->>'ok')::boolean then return v_r; end if;
    v_k := v_k + 1;
    v_admissions := v_admissions || jsonb_build_array(jsonb_build_object('ticket_id', v_m.id, 'at', p_at));
  end loop;
  return jsonb_build_object('ok', true, 'group', true, 'pass_id', p_pass, 'name', v_l.holder_name, 'dni', v_l.holder_dni,
                            'admitted', v_k, 'admissions', v_admissions, 'size', v_size, 'used', v_used + v_k,
                            'remaining', v_left - v_k, 'type', v_type, 'vip', coalesce(v_vip, false));
end $$;

CREATE OR REPLACE FUNCTION public.door_list(p_event uuid) RETURNS TABLE(ticket_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status, blocked boolean, verify_key text, used_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select t.id, t.holder_name, t.holder_dni, tt.name, t.status,
         exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni),
         private.qr_key(s.secret), t.used_at
    from tickets t
    join ticket_secrets s on s.ticket_id = t.id
    join ticket_types tt on tt.id = t.ticket_type_id
   where t.event_id = p_event and tt.sector <> 'bus' and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;

CREATE OR REPLACE FUNCTION public.door_list_v2(p_event uuid)
returns table(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status,
  blocked boolean, verify_key text, used_at timestamptz, vip boolean, deadline timestamptz, balance_due integer)
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select t.id,coalesce(t.pass_id,t.id),t.holder_name,t.holder_dni,tt.name,t.status,
    exists(select 1 from blacklist bl where bl.event_id=t.event_id and bl.dni=t.holder_dni),
    case when private.qr_mode(p_event) = 'solo' then null else private.qr_key(s.secret) end,
    t.used_at,tt.vip,private.night_deadline(e.starts_at,bt.entry_until),
    greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid)
  from tickets t
  join ticket_secrets s on s.ticket_id=t.id
  join ticket_types tt on tt.id=t.ticket_type_id
  join batches bt on bt.id=t.batch_id
  join events e on e.id=t.event_id
  join orders o on o.id=t.order_id
  where t.event_id=p_event and tt.sector <> 'bus' and (private.has_role(p_event,'puerta') or private.is_owner(p_event));
$$;

CREATE OR REPLACE FUNCTION public.door_offline_list(p_event uuid) RETURNS TABLE(ticket_id uuid, holder_name text, holder_dni text, status public.ticket_status, secret_hash text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select t.id, t.holder_name, t.holder_dni, t.status, encode(extensions.digest(s.secret, 'sha256'), 'hex')
    from tickets t join ticket_secrets s on s.ticket_id = t.id
    join ticket_types tt on tt.id = t.ticket_type_id and tt.sector <> 'bus'
   where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;

CREATE OR REPLACE FUNCTION public.door_list_v3(p_event uuid)
returns table(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status,
  blocked boolean, verify_key text, qr_gen text, qr_check text, used_at timestamptz, vip boolean, deadline timestamptz, balance_due integer)
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select t.id, coalesce(t.pass_id, t.id), t.holder_name, t.holder_dni, tt.name, t.status,
    exists(select 1 from blacklist bl where bl.event_id = t.event_id and bl.dni = t.holder_dni),
    case when private.qr_mode(p_event) = 'solo' then null else private.qr_key(s.secret) end,
    private.qr_gen(s.secret),
    -- Para celulares que no saben comprobar Ed25519: 16 hex del sha256 de la firma vigente (sirve para comparar, no
    -- para fabricar un QR).
    case when q.gen = private.qr_gen(s.secret) then left(encode(extensions.digest(q.sig, 'sha256'), 'hex'), 16) end,
    t.used_at, tt.vip, private.night_deadline(e.starts_at, bt.entry_until),
    greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid)
  from tickets t
  join ticket_secrets s on s.ticket_id = t.id
  join ticket_types tt on tt.id = t.ticket_type_id
  join batches bt on bt.id = t.batch_id
  join events e on e.id = t.event_id
  join orders o on o.id = t.order_id
  left join private.qr_signatures q on q.ticket_id = t.id
  where t.event_id = p_event and tt.sector <> 'bus' and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;

-- La lista completa, con los pasajes marcados. Es otra función para que un celular con la web anterior (que pide la v3 y no
-- conoce el bus) nunca los reciba: sin señal los dejaría pasar.
CREATE OR REPLACE FUNCTION public.door_list_v4(p_event uuid)
returns table(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status,
  blocked boolean, verify_key text, qr_gen text, qr_check text, used_at timestamptz, vip boolean, deadline timestamptz, balance_due integer, bus boolean)
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select t.id, coalesce(t.pass_id, t.id), t.holder_name, t.holder_dni, tt.name, t.status,
    exists(select 1 from blacklist bl where bl.event_id = t.event_id and bl.dni = t.holder_dni),
    case when private.qr_mode(p_event) = 'solo' then null else private.qr_key(s.secret) end,
    private.qr_gen(s.secret),
    -- Para celulares que no saben comprobar Ed25519: 16 hex del sha256 de la firma vigente (sirve para comparar, no
    -- para fabricar un QR).
    case when q.gen = private.qr_gen(s.secret) then left(encode(extensions.digest(q.sig, 'sha256'), 'hex'), 16) end,
    t.used_at, tt.vip, private.night_deadline(e.starts_at, bt.entry_until),
    greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid), tt.sector = 'bus'
  from tickets t
  join ticket_secrets s on s.ticket_id = t.id
  join ticket_types tt on tt.id = t.ticket_type_id
  join batches bt on bt.id = t.batch_id
  join events e on e.id = t.event_id
  join orders o on o.id = t.order_id
  left join private.qr_signatures q on q.ticket_id = t.id
  where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;
revoke all on function public.door_list_v4(uuid) from public, anon;
grant execute on function public.door_list_v4(uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.expire_reservations() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o record; v_i order_items; n int:=0;
begin
  for v_o in select id from orders where status='pendiente' and reserved_until<now()
    and not(pay_method='transferencia' and transfer_reported_at is not null and transfer_reported_at > now() - interval '48 hours') for update skip locked loop
    perform confirm_payment(v_o.id,null,false); n:=n+1;
  end loop;
  for v_o in select id,event_id from orders where status='pagada' and contract_total>total+balance_paid
    and balance_due_at<now() and not exists(select 1 from tickets k join ticket_types tt on tt.id=k.ticket_type_id
      where k.order_id=orders.id and k.status='usada' and tt.sector<>'bus')
    for update skip locked loop
    for v_i in select * from order_items where order_id=v_o.id loop
      update batches set sold=greatest(0,sold-v_i.quantity) where id=v_i.batch_id;
    end loop;
    update tickets set status='anulada' where order_id=v_o.id and status='valida';
    update orders set status='expirada' where id=v_o.id;
    perform private.audit(v_o.event_id,'seña.vencida','orders',v_o.id::text,jsonb_build_object('seña_no_reintegrada',true));
    n:=n+1;
  end loop;
  update event_roles r set active = false
   where r.active and r.role in ('puerta','barra')
     and exists (select 1 from events e where e.id = r.event_id and e.status = 'finalizado')
     and exists (select 1 from audit_log a where a.event_id = r.event_id and a.action = 'evento.finalizado' and a.at < now() - interval '12 hours');
  update events set status='en_venta',settings=settings-'sale_opens_at'
    where status::text in ('borrador','pausada') and (settings->>'sale_opens_at')::timestamptz<=now();
  return n;
end $$;

CREATE OR REPLACE FUNCTION public.redeem_benefit(p_link uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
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
    if v_b.batch_id is not null then
      -- Tanda elegida al regalar: vale aunque todavía no esté a la venta; solo hace falta lugar.
      select * into v_batch from batches where id = v_b.batch_id and sold + reserved + v_b.quantity <= quota for update;
    else
      select * into v_batch from batches where ticket_type_id = v_t.id and sold + reserved + v_b.quantity <= quota order by sort_order limit 1 for update;
    end if;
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
    select * into v_ticket from tickets where owner_id = auth.uid() and event_id = v_l.event_id and status = 'valida'
       and not exists (select 1 from ticket_types tt where tt.id = tickets.ticket_type_id and tt.sector = 'bus')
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
    update benefit_links set redeemed_at = now() where id = v_l.id;
  end if;
  perform private.audit(v_l.event_id, 'beneficio.canjear', 'benefit_link', v_l.id::text, jsonb_build_object('tipo', v_b.kind));
  return jsonb_build_object('ok', true, 'kind', v_b.kind, 'order_id', v_order);
end $_$;

CREATE OR REPLACE FUNCTION public.transactions_summary(p_event uuid, p_scope text, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_bucket text DEFAULT 'hora'::text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb; v_recon jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_scope not in ('entradas', 'barra') then raise exception 'Sección inválida' using errcode = '22023'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  -- La conciliación sale de la misma cuenta que la lista, para que los números coincidan siempre.
  v_recon := public.transactions_overview(p_event, p_scope, null, null, null, p_from, p_to, 1, 0)->'totales';

  if p_scope = 'entradas' then
    with o as (
      select o.*, coalesce(o.paid_at, o.created_at) as at,
        coalesce(o.pay_method, case when o.channel = 'efectivo' then 'efectivo' end, 'mp') as method,
        mp.fee as mp_fee
      from orders o
      left join recon_items ri on ri.kind = 'orden' and ri.ref_id = o.id
      left join mp_payments mp on mp.id = coalesce(ri.payment_id, o.mp_payment_id)
      where o.event_id = p_event and o.status in ('pagada', 'reembolsada')
        and (p_from is null or coalesce(o.paid_at, o.created_at) >= p_from) and (p_to is null or coalesce(o.paid_at, o.created_at) < p_to)
    ), paid as (select * from o where status = 'pagada'),
    items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) filter (where t.sector <> 'bus') as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from paid), 0),
      'cantidad', (select count(*) from paid),
      'cargos', coalesce((select sum(fees) from paid), 0),
      'comision', coalesce((select sum(mp_fee) from paid), 0),
      'devuelto', coalesce((select sum(total) from o where status = 'reembolsada'), 0),
      'cantidad_devuelta', (select count(*) from o where status = 'reembolsada'),
      'unidades', coalesce((select sum(qty) from items), 0),
      'personas', coalesce((select sum(people) from items), 0),
      'ultima', (select max(at) from paid),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'medios', coalesce((select jsonb_agg(jsonb_build_object('id', method, 'monto', m, 'cantidad', c) order by m desc)
          from (select method, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'monto', amount) order by amount desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n, sum(p.total) m, count(*) c
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  else
    with s as (
      select s.*, coalesce(sh.station, s.station) as bar, coalesce(u.name, 'Sin nombre') as who, mp.fee as mp_fee
        from bar_sales s
        left join bar_shifts sh on sh.id = s.shift_id
        left join profiles u on u.id = s.by
        left join recon_items ri on ri.kind = 'barra' and ri.ref_id = s.id
        left join mp_payments mp on mp.id = ri.payment_id
       where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
    ), ok as (select * from s where voided_at is null),
    lines as (
      select coalesce(bp.name, 'Producto') as name, sum((i->>'quantity')::int) as qty,
             sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, bp.price, 0)) as amount
        from ok, jsonb_array_elements(ok.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid
       group by 1
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from ok), 0),
      'cantidad', (select count(*) from ok),
      'cargos', 0,
      'comision', coalesce((select sum(mp_fee) from ok), 0),
      'devuelto', coalesce((select sum(total) from s where voided_at is not null), 0),
      'cantidad_devuelta', (select count(*) from s where voided_at is not null),
      'unidades', coalesce((select sum(qty) from lines), 0),
      'personas', (select count(distinct wallet_id) from ok where wallet_id is not null),
      'ultima', (select max(at) from ok),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      -- Cómo entró la plata: una venta puede pagarse parte con saldo y parte en efectivo o transferencia.
      'medios', (select coalesce(jsonb_agg(x order by (x->>'monto')::int desc), '[]'::jsonb) from (
          select jsonb_build_object('id', 'efectivo', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'efectivo'), 0), 'cantidad', count(*) filter (where extra_method = 'efectivo' and paid_extra > 0)) x from ok
          union all select jsonb_build_object('id', 'transferencia', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'qr_mp'), 0), 'cantidad', count(*) filter (where extra_method = 'qr_mp' and paid_extra > 0)) from ok
          union all select jsonb_build_object('id', 'saldo', 'monto', coalesce(sum(from_wallet), 0), 'cantidad', count(*) filter (where from_wallet > 0)) from ok
        ) m where (x->>'monto')::int > 0),
      'beneficios', coalesce((select sum(discount) from ok), 0),
      'por_producto', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', qty, 'monto', amount) order by amount desc, name) from lines), '[]'::jsonb),
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', bar, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(bar, 'Barra') bar, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      'por_barman', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'monto', m, 'cantidad', c, 'anuladas', v) order by m desc)
          from (select who, coalesce(sum(total) filter (where voided_at is null), 0) m, count(*) filter (where voided_at is null) c, count(*) filter (where voided_at is not null) v from s group by 1) x), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  end if;
  return v_out;
end $$;

-- Crear un bus en un solo paso: si naciera como entrada común y después se cambiara, un corte de señal lo dejaría a la venta
-- como entrada. Mismos parámetros y permisos (RLS de quien llama) que create_ticket_type_with_batch.
create function public.create_bus_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer, p_batch_description text default '') returns uuid
language plpgsql set search_path = '' as $$
declare v_type uuid;
begin
  v_type := public.create_ticket_type_with_batch(p_event, p_name, p_kind, p_description, p_people_per_unit, p_bar_credit, p_max_per_order,
    p_batch_name, p_price, p_quota, p_service_fee, p_free, p_max_per_dni, p_batch_description);
  update public.ticket_types set sector = 'bus' where id = v_type;
  if not found then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return v_type;
end $$;
revoke all on function public.create_bus_with_batch(uuid, text, public.ticket_kind, text, integer, integer, integer, text, integer, integer, integer, boolean, integer, text) from public, anon;
grant execute on function public.create_bus_with_batch(uuid, text, public.ticket_kind, text, integer, integer, integer, text, integer, integer, integer, boolean, integer, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.promoter_board(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_owner boolean := private.is_owner(p_event); v_mode text; v_basis text; v_rows jsonb;
begin
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select coalesce(settings->>'goal_mode', 'mayor'), coalesce(settings->>'goal_basis', 'pagadas') into v_mode, v_basis from events where id = p_event;
  with prom as (
    select r.user_id, p.name from event_roles r join profiles p on p.id = r.user_id
     where r.event_id = p_event and r.role = 'rrpp' and (v_owner or r.user_id in (select private.visible_promoters(p_event))) and (r.active or exists (select 1 from tickets tk where tk.event_id = p_event and tk.promoter_id = r.user_id) or exists (select 1 from promoter_payouts po where po.event_id = p_event and po.promoter_id = r.user_id))
  ), sold as (
    select t.promoter_id,
           count(*) filter (where tt.commission_pct is null and not b.free) as entries,
           count(*) filter (where tt.commission_pct is null and not b.free and t.status = 'usada') as checked_in
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
      join orders o on o.id = t.order_id
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada' and tt.sector <> 'bus'
     group by 1
  ), puntos as (
    -- Para los premios de entrada: cada entrada individual vale 1 y cada promo de grupo vale 2, sea de 2 o de 5
    -- (por compra; alcanza con que quede válida, o haya ingresado, al menos una de sus personas).
    select x.promoter_id, sum(case when x.per_unit > 1 then 2 * ceil(x.n::numeric / x.per_unit) else x.n end)::int as points
      from (
        select t.promoter_id, greatest(1, tt.people_per_unit) as per_unit, count(*) as n
          from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
          join orders o on o.id = t.order_id
         where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
           and tt.commission_pct is null and tt.sector <> 'bus' and not b.free and (v_basis <> 'ingresadas' or t.status = 'usada')
         group by t.promoter_id, t.order_id, tt.id, tt.people_per_unit
      ) x group by 1
  ), vip as (
    select o.promoter_id, coalesce(sum(i.quantity) filter (where tt.sector <> 'bus'), 0) as units,
           sum(round(i.quantity * i.unit_price * net.factor * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total))))) as amount,
           sum(round(i.quantity * i.unit_price * net.factor * tt.commission_pct / 100.0 * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total)))))::int as commission
      from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
      -- subtotal ya descuenta el cupón, sin los cargos. El denominador incluye
      -- TODAS las líneas, también generales, para repartir proporcionalmente.
      -- En señas subtotal es el primer cobro menos cargos: no es un descuento;
      -- se conserva su proporción cobrada/contrato, incluido balance_paid.
      cross join lateral (
        select case when o.contract_total is null then
          o.subtotal::numeric / greatest(1, (select sum(oi.quantity::numeric * oi.unit_price) from order_items oi where oi.order_id = o.id))
          else 1::numeric end as factor
      ) net
     where o.event_id = p_event and o.status = 'pagada' and o.promoter_id is not null and tt.commission_pct is not null
     group by 1
  ), base as (
    select pr.user_id, pr.name, coalesce(s.entries, 0) as entries, coalesce(s.checked_in, 0) as checked_in, coalesce(pt.points, 0) as reward_points,
           coalesce(v.units, 0) as vip_units, coalesce(v.amount, 0) as vip_amount, coalesce(v.commission, 0) as vip_commission,
           coalesce((select sum(amount) from promoter_payouts po where po.event_id = p_event and po.promoter_id = pr.user_id), 0) as paid
      from prom pr left join sold s on s.promoter_id = pr.user_id left join puntos pt on pt.promoter_id = pr.user_id left join vip v on v.promoter_id = pr.user_id
  ), goals as (
    select b.*,
      (select case when v_mode = 'acumulado' then coalesce(sum(g.reward), 0)
              else coalesce((array_agg(g.reward order by g.min_count desc, g.reward desc))[1], 0) end
         from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0 and (g.promoter_id is null or g.promoter_id = b.user_id)
          and g.min_count <= case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as goal_reward,
      (select min(g.min_count) from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as next_goal,
      (select g.reward from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end order by g.min_count limit 1) as next_reward
    from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'promoter_id', g.user_id, 'name', g.name, 'entries', g.entries, 'checked_in', g.checked_in, 'vip_units', g.vip_units,
      'next_goal', g.next_goal, 'reward_points', g.reward_points, 'me', g.user_id = auth.uid())
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'next_reward', g.next_reward,
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'rows', v_rows);
end $$;

CREATE OR REPLACE FUNCTION public.my_events() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'venue', e.venue, 'status', e.status,
      'cover', e.settings->>'cover', 'capacity', e.capacity,
      'bar', coalesce((e.settings->>'bar_enabled')::boolean, true), 'door', coalesce((e.settings->>'door_enabled')::boolean, true),
      'web', not coalesce((e.settings->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((e.settings->>'show_remaining')::boolean, false),
      'roles', (select jsonb_agg(distinct r.role) from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active),
      'sold', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null and t.sector <> 'bus') end,
      'quota', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null and t.sector <> 'bus') end,
      'revenue', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(o.total + coalesce(o.balance_paid, 0)), 0) from orders o where o.event_id = e.id and o.status = 'pagada') end,
      'inside', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select count(*) from tickets t join ticket_types tt on tt.id = t.ticket_type_id where t.event_id = e.id and t.used_at is not null and tt.sector <> 'bus') end,
      'deletable', d.owner and d.block is null,
      'delete_block', case when d.owner then d.block end,
      'retire_block', case when d.owner and d.block is not null then private.event_retire_block(e.id) end
    ) x
    from events e
    cross join lateral (select private.is_owner(e.id) as owner) o
    cross join lateral (select o.owner, case when o.owner then private.event_delete_block(e.id) end as block) d
   where not e.is_sandbox and not private.is_retired(e.id)
     and exists (select 1 from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active and r.role <> 'cliente')
  ) s
$$;

CREATE OR REPLACE FUNCTION public.owner_dashboard(p_event uuid) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_capacity integer;
  v_fee numeric;
  v jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver el resumen.' using errcode = '42501';
  end if;
  select e.capacity, coalesce(nullif(e.settings->>'mp_fee_pct', '')::numeric, 0) into v_capacity, v_fee
  from events e where e.id = p_event;

  with paid as (
    select o.* from orders o where o.event_id = p_event and o.status = 'pagada'
  ), outside as (
    select s.amount, s.pay_method from outside_sales s where s.event_id = p_event
  ), live as (
    select t.* from tickets t join ticket_types tt on tt.id = t.ticket_type_id
    where t.event_id = p_event and t.status <> 'anulada' and tt.sector <> 'bus'
  ), live_wallets as (
    select w.* from wallets w
    where w.event_id = p_event
      and not exists (select 1 from tickets t where t.event_id = p_event and t.status = 'anulada' and t.wallet_id = w.id)
  ), money as (
    select
      coalesce(sum(p.total + coalesce(p.balance_paid, 0)), 0) as orders_gross,
      coalesce(sum(case when p.pay_method = 'transferencia' then p.total else 0 end)
             + sum(case when p.balance_pay_method = 'transferencia' then coalesce(p.balance_paid, 0) else 0 end), 0) as transfer,
      coalesce(sum(case when coalesce(p.pay_method, 'mp') = 'mp'
                         and coalesce(p.pay_method, '') not in ('gratis', 'beneficio') and p.total <> 0
                        then p.total else 0 end), 0) as mp,
      coalesce(sum(case when p.balance_pay_method = 'efectivo' then coalesce(p.balance_paid, 0) else 0 end), 0) as cash
    from paid p
  ), out_money as (
    select
      coalesce(sum(amount), 0) as gross,
      coalesce(sum(amount) filter (where pay_method = 'transferencia'), 0) as transfer,
      coalesce(sum(amount) filter (where pay_method = 'efectivo'), 0) as cash,
      coalesce(sum(amount) filter (where pay_method = 'otro'), 0) as other
    from outside
  ), promoters_rows as (
    select x.promoter_id,
           coalesce(pr.name, '—') as name,
           x.people, x.checked_in,
           coalesce((select sum(p.subtotal + coalesce(p.balance_paid, 0)) from paid p where p.promoter_id = x.promoter_id), 0) as revenue
    from (
      select l.promoter_id, count(*) as people, count(*) filter (where l.status = 'usada') as checked_in
      from live l where l.promoter_id is not null group by l.promoter_id
    ) x
    left join profiles pr on pr.id = x.promoter_id
  ), hourly as (
    select date_trunc('hour', o.paid_at) as h, count(*) as people
    from live l join orders o on o.id = l.order_id
    where o.status = 'pagada' and o.paid_at >= now() - interval '24 hours'
    group by 1
  )
  select jsonb_build_object(
    'people', (select count(*) from live),
    'inside', (select count(*) from live where status = 'usada'),
    'capacity', coalesce(v_capacity, 0),
    'gross', m.orders_gross + om.gross,
    'mp', m.mp,
    'transfer', m.transfer + om.transfer,
    'cash', m.cash + om.cash,
    'other', om.other,
    'outsideGross', om.gross,
    'mpFees', round(m.mp * v_fee / 100),
    'barCreditSold', (select coalesce(sum(initial), 0) from live_wallets),
    'barCreditUsed', (select coalesce(sum(initial - balance), 0) from live_wallets),
    'byPromoter', coalesce((select jsonb_agg(jsonb_build_object('userId', r.promoter_id, 'name', r.name, 'people', r.people,
        'checkedIn', r.checked_in, 'revenue', r.revenue) order by r.people desc, r.revenue desc) from promoters_rows r), '[]'::jsonb),
    'hourly', coalesce((select jsonb_agg(jsonb_build_object('t', h.h, 'people', h.people) order by h.h) from hourly h), '[]'::jsonb),
    'at', now()
  ) into v
  from money m, out_money om;
  return v;
end $$;

CREATE OR REPLACE FUNCTION public.push_test() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v_ev events; v_count int;
begin
  if auth.uid() is null or not private.is_any_owner() then raise exception 'Solo los dueños reciben avisos.' using errcode = '42501'; end if;
  if not exists (select 1 from push_subscriptions where user_id = auth.uid() and disabled_at is null) then
    raise exception 'Primero activá los avisos en este celular.' using errcode = '22023';
  end if;
  -- La próxima fecha abierta de la que soy dueño (para la imagen y el total).
  select e.* into v_ev from events e
   where e.id in (select private.open_events()) and private.is_owner(e.id)
   order by e.starts_at limit 1;
  if v_ev.id is not null then
    select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) into v_count
      from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_ev.id and t.archived_at is null and t.sector <> 'bus';
  end if;
  insert into push_outbox (only_user, event_id, title, body, url) values (
    auth.uid(), v_ev.id, '💸 Venta · $20.000 (prueba)',
    '2× ENTRADA GENERAL · Lucía Fernández · pública Tomi' || E'\n' ||
      coalesce(v_ev.venue || ' ' || to_char(v_ev.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' || v_count || ' entradas',
               'Así te va a llegar cada entrada vendida o QR entregado.'),
    '/panel/ventas');
  perform private.push_kick();
end $_$;

CREATE OR REPLACE FUNCTION public.push_worker_batch() RETURNS jsonb
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select q.id,
      coalesce(q.title, case
        when o.pay_method = 'beneficio' then '🎁 Regalo entregado'
        when o.total <= 0 then '🎟️ QR gratis entregado'
        else '💸 Venta · $' || replace(to_char(o.total, 'FM999,999,999'), ',', '.') end) as title,
      coalesce(q.body, concat_ws(E'\n',
        concat_ws(' · ',
          (select string_agg(i.quantity || '× ' || btrim(t.name), ', ' order by t.sort_order) from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = o.id),
          nullif(btrim(o.buyer_name), ''),
          (select 'pública ' || split_part(p.name, ' ', 1) from profiles p where p.id = o.promoter_id)),
        e.venue || ' ' || to_char(e.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' ||
          (select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
            where t.event_id = e.id and t.archived_at is null and t.sector <> 'bus') || ' entradas')) as body,
      coalesce(q.url, '/panel/ventas') as url,
      case when e.settings->>'cover' ~ '^https://' then e.settings->>'cover' end as image,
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
$_$;

CREATE OR REPLACE FUNCTION public.guest_view(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_scopes text[]; v_det text[];
  v_plata boolean; v_out jsonb; v_block jsonb;
  v_none constant jsonb := '{}'::jsonb;
begin
  select a.scopes, a.details into v_scopes, v_det from private.guest_access_of(p_event) a;
  if auth.uid() is null or v_scopes is null then
    raise exception 'No tenés acceso a esta fecha.' using errcode = '42501';
  end if;
  select jsonb_build_object('event', jsonb_build_object('id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue,
           'status', e.status, 'capacity', e.capacity), 'scopes', to_jsonb(v_scopes), 'details', to_jsonb(v_det))
    into v_out from events e where e.id = p_event;

  if 'ventas' = any(v_scopes) then
    v_plata := 'ventas_plata' = any(v_det);
    with paid as (
      select o.*, coalesce(o.paid_at, o.created_at) as at,
             (select coalesce(sum(i.quantity * t.people_per_unit), 0) from order_items i join ticket_types t on t.id = i.ticket_type_id
               where i.order_id = o.id and t.sector <> 'bus') as people
        from orders o where o.event_id = p_event and o.status = 'pagada'
    ), items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    ), outside as (select coalesce(sum(amount), 0) as amount from outside_sales where event_id = p_event)
    select jsonb_build_object(
      'compras', (select count(*) from paid),
      'vendidas', (select count(*) from tickets k join ticket_types t on t.id = k.ticket_type_id where k.event_id = p_event and k.status <> 'anulada' and t.sector <> 'bus'),
      'cupo', (select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
                where t.event_id = p_event and t.archived_at is null and t.sector <> 'bus'),
      'ultima', (select max(at) from paid),
      'por_dia', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'cantidad', c) || case when v_plata then jsonb_build_object('monto', m) else v_none end order by b)
          from (select private.bucket_of(at, 'dia') b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'personas', people)
                                             || case when v_plata then jsonb_build_object('monto', amount) else v_none end
          order by case when v_plata then amount end desc, qty desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'cantidad', c, 'personas', pp)
                                                || case when v_plata then jsonb_build_object('monto', m) else v_none end
          order by case when v_plata then m end desc, c desc, n)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n,
                       sum(p.total) m, count(*) c, sum(p.people) pp
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb)
    ) || case when v_plata then jsonb_build_object(
      'recaudado', coalesce((select sum(total + coalesce(balance_paid, 0)) from paid), 0) + (select amount from outside),
      'por_fuera', (select amount from outside),
      'devuelto', coalesce((select sum(total) from orders where event_id = p_event and status = 'reembolsada'), 0)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('ventas', v_block);
  end if;

  if 'ingreso' = any(v_scopes) then
    with door as (
      select s.*,
        case when not s.ok or s.action in ('grupo', 'consulta') then 0
             when s.action = 'grupo_ingreso' then coalesce(s.admitted, 1) else 1 end as people
        from qr_scans s where s.event_id = p_event and s.place = 'puerta' and lower(btrim(coalesce(s.gate, ''))) <> 'bus'
    ), tk as (
      select count(*) filter (where k.status in ('valida', 'usada')) as sold,
             count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
        from tickets k join ticket_types t on t.id = k.ticket_type_id where k.event_id = p_event and t.sector <> 'bus'
    )
    select jsonb_build_object(
      'vendidas', (select sold from tk),
      'adentro', (select inside from tk),
      'capacidad', (select capacity from events where id = p_event),
      'entraron', (select coalesce(sum(people), 0) from door),
      'ultimos_15', (select coalesce(sum(people), 0) from door where at >= now() - interval '15 minutes'),
      'primera', (select min(at) from door where people > 0),
      'ultima', (select max(at) from door where people > 0)
    ) || case when 'ingreso_hora' = any(v_det) then jsonb_build_object(
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e)
                                             || case when 'ingreso_puertas' = any(v_det) then jsonb_build_object('rechazos', r) else v_none end order by b)
          from (select private.bucket_of(at, 'hora') b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb)
    ) else v_none end
      || case when 'ingreso_puertas' = any(v_det) then jsonb_build_object(
      'rechazos', (select count(*) from door where not ok),
      'lecturas', (select count(*) from door),
      'sin_senal', (select count(*) from door where action = 'sin_senal'),
      'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
          from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('ingreso', v_block);
  end if;

  if 'barra' = any(v_scopes) then
    v_plata := 'barra_plata' = any(v_det);
    with s as (select * from bar_sales where event_id = p_event and voided_at is null)
    select jsonb_build_object(
      'ventas', (select count(*) from s),
      'anuladas', (select count(*) from bar_sales where event_id = p_event and voided_at is not null)
    ) || case when v_plata then jsonb_build_object('total', coalesce((select sum(total) from s), 0)) else v_none end
      -- guest_access_of ya saca barra_pagos si no está barra_plata.
      || case when 'barra_pagos' = any(v_det) then jsonb_build_object(
      'efectivo', coalesce((select sum(paid_extra) from s where extra_method = 'efectivo'), 0),
      'transferencia', coalesce((select sum(paid_extra) from s where extra_method = 'qr_mp'), 0),
      'saldo', coalesce((select sum(from_wallet) from s), 0),
      'beneficios', coalesce((select sum(discount) from s), 0)
    ) else v_none end
      || case when 'barra_productos' = any(v_det) then jsonb_build_object(
      'por_producto', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', qty)
                                                 || case when v_plata then jsonb_build_object('monto', amount) else v_none end
          order by qty desc, name) from (
          select p.name, sum((i->>'quantity')::int) qty, sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, p.price)) amount
            from s, jsonb_array_elements(s.items) i join bar_products p on p.id = (i->>'product_id')::uuid
           group by i->>'product_id', p.name) q), '[]'::jsonb)
    ) else v_none end
      || case when 'barra_detalle' = any(v_det) then jsonb_build_object(
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', station, 'cantidad', c)
                                              || case when v_plata then jsonb_build_object('monto', m) else v_none end
          order by case when v_plata then m end desc, c desc, station)
          from (select coalesce(station, 'Barra') station, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb),
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'cantidad', c)
                                             || case when v_plata then jsonb_build_object('monto', m) else v_none end order by b)
          from (select private.bucket_of(at, 'hora') b, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('barra', v_block);
  end if;

  return v_out;
end $$;

CREATE OR REPLACE FUNCTION public.qr_scans_summary(p_event uuid, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_bucket text DEFAULT '15min'::text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  with sc as (
    select s.*, coalesce(u.name, 'Sin nombre') as who,
      -- Personas que pasaron con esta lectura (un QR de grupo puede hacer entrar a varias).
      case when not s.ok or s.place <> 'puerta' or s.action in ('grupo', 'consulta') then 0
           when s.action = 'grupo_ingreso' then coalesce(s.admitted, 1) else 1 end as people
      from qr_scans s left join profiles u on u.id = s.scanned_by
     where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
  ), door as (select * from sc where place = 'puerta' and lower(btrim(coalesce(gate, ''))) <> 'bus'), bar as (select * from sc where place = 'barra'),
  tk as (
    select t.name, t.vip, count(*) filter (where k.status in ('valida', 'usada')) as sold, count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
      from tickets k join ticket_types t on t.id = k.ticket_type_id
     where k.event_id = p_event and t.sector <> 'bus' group by t.name, t.vip
  ), qr as (
    -- Un QR por entrada suelta y uno por grupo o mesa (todo el grupo comparte el QR del titular).
    select coalesce(k.pass_id, k.id) as qr, bool_or(k.status = 'usada' or k.used_at is not null) as scanned
      from tickets k join ticket_types t on t.id = k.ticket_type_id
     where k.event_id = p_event and k.status in ('valida', 'usada') and t.sector <> 'bus' group by 1
  )
  select jsonb_build_object(
    'qr_total', (select count(*) from qr),
    'qr_escaneados', (select count(*) from qr where scanned),
    'vendidas', coalesce((select sum(sold) from tk), 0),
    'adentro', coalesce((select sum(inside) from tk), 0),
    'capacidad', (select capacity from events where id = p_event),
    'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'vendidas', sold, 'adentro', inside) order by sold desc, name) from tk where sold > 0), '[]'::jsonb),
    'bus', (select case when count(*) > 0 then jsonb_build_object('vendidos', count(*), 'subieron', count(*) filter (where k.status = 'usada')) end
              from tickets k join ticket_types t on t.id = k.ticket_type_id
             where k.event_id = p_event and t.sector = 'bus' and k.status in ('valida', 'usada')),
    'ultimos_15', (select coalesce(sum(people), 0) from door where at >= now() - interval '15 minutes'),
    'entraron', (select coalesce(sum(people), 0) from door),
    'rechazos', (select count(*) from door where not ok),
    'lecturas', (select count(*) from door),
    'primera', (select min(at) from door where people > 0),
    'ultima', (select max(at) from door where people > 0),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
        from (select private.bucket_of(at, p_bucket) b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
        from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_quien', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'entraron', e, 'rechazos', r, 'lecturas', c) order by c desc, who)
        from (select who, sum(people) e, count(*) filter (where not ok) r, count(*) c from door group by 1) x), '[]'::jsonb),
    'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from door where not ok group by 1) m), '{}'::jsonb),
    'sin_senal', (select count(*) from door where action = 'sin_senal'),
    'sin_senal_demora_max', (select coalesce(max(extract(epoch from logged_at - at))::int, 0) from door where action = 'sin_senal'),
    'a_mano', (select count(*) from door where action = 'manual'),
    'barra', jsonb_build_object(
      'consultas', (select count(*) from bar),
      'validas', (select count(*) from bar where ok),
      'rechazos', (select count(*) from bar where not ok),
      'personas', (select count(distinct ticket_id) from bar where ok),
      'saldo_promedio', (select coalesce(round(avg(balance))::int, 0) from bar where ok and balance is not null),
      'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from bar where not ok group by 1) m), '{}'::jsonb),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
          from (select private.bucket_of(at, p_bucket) b, count(*) filter (where ok) e, count(*) filter (where not ok) r from bar group by 1) x), '[]'::jsonb))
  ) into v_out;
  return v_out;
end $$;

CREATE OR REPLACE FUNCTION private.mail_pass(p_lead uuid) returns jsonb
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select jsonb_build_object('holder',l.holder_name,'type',tt.name,'vip',tt.vip,'kind',tt.kind::text,'bus',tt.sector='bus','detail',coalesce(tt.detail,''),
    'people',(select count(*) from tickets m where coalesce(m.pass_id,m.id)=l.id and m.status='valida'),
    'until',b.entry_until,'credit',coalesce(w.balance,0),'token',private.qr_display(l.id))
  from tickets l join ticket_types tt on tt.id=l.ticket_type_id left join batches b on b.id=l.batch_id
    left join wallets w on w.id=l.wallet_id
  where l.id=p_lead and l.id=coalesce(l.pass_id,l.id) and l.status='valida'
$$;
