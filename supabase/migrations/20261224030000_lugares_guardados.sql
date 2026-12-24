-- Nunca vender, regalar ni prometer algo que no hay (decisión 024).
--  1. Lugares guardados (private.place_holds): un premio ganado por una pública y cada link de regalo de una entrada guardan su
--     lugar en la tanda, con los adicionales que lleva la entrada. Se cuentan en batches.reserved (así ya los respetan la web, el
--     pago, el aforo y los links) y aparte en batches.held, para que el panel diga cuántos son.
--     Se sueltan solos: al canjear, anular el link, vencer el plazo para reclamar, devolverse la venta que daba el premio o terminar la fiesta.
--  2. Regalo, premio y efectivo entregan (y descuentan) lo que la entrada lleva incluido.
--  3. Una tanda "hasta las 00:00" deja de venderse, regalarse y canjearse a esa hora. Nada se canjea con la fiesta terminada.
--  4. El aforo y los topes por sector no pueden quedar por debajo de lo vendido o reservado.
--  5. Al devolver un pago, lo que ya se usó o entregó no vuelve al stock.
--
-- Vuelta atrás, en una transacción y en este orden:
--   1. drop trigger orders_goal_holds on orders; drop trigger promoter_goals_holds on promoter_goals; drop trigger promoter_goals_check on
--      promoter_goals; drop trigger events_guard_capacity on events (así nada guarda un lugar nuevo en el medio);
--   2. delete from private.place_holds (suelta los lugares: por eso place_holds_count y batches_held se sacan después, o quedan);
--   3. recrear cada función de "Funciones que ya existían" con su pg_get_functiondef de una base local con las migraciones hasta
--      20261223030000. No copiarlas de un archivo viejo: varias tienen parches encima y una versión anterior paga de más a las públicas.
--   La tabla, la columna y las funciones nuevas de private pueden quedar.

alter table public.batches add column held integer not null default 0 check (held >= 0);
comment on column public.batches.held is 'De reserved, cuántos son lugares guardados para premios y regalos sin canjear (decisión 024).';

create table private.place_holds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  goal_id uuid references public.promoter_goals(id) on delete cascade,
  promoter_id uuid references public.profiles(id) on delete cascade,
  link_id uuid references public.benefit_links(id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete cascade,   -- null: premio ganado que todavía no consiguió lugar
  quantity integer not null check (quantity > 0),
  included boolean not null default false,
  created_at timestamptz not null default now(),
  check ((link_id is null) = (goal_id is not null and promoter_id is not null) and (goal_id is null) = (promoter_id is null)),
  check (batch_id is not null or goal_id is not null)
);
create index place_holds_event_idx on private.place_holds (event_id);
create index place_holds_goal_idx on private.place_holds (goal_id, promoter_id);
create index place_holds_promoter_idx on private.place_holds (promoter_id);
create index place_holds_link_idx on private.place_holds (link_id);
create index place_holds_type_idx on private.place_holds (ticket_type_id);
create index place_holds_batch_idx on private.place_holds (batch_id);
alter table private.place_holds enable row level security;
revoke all on private.place_holds from public, anon, authenticated;

-- Guardar suma y soltar resta, siempre acá: ninguna función toca `held` a mano.
create function private.trg_place_hold() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- La fecha antes que las tandas, también cuando el lugar se suelta en cascada (borrar un regalo o un objetivo).
  perform 1 from public.events where id = case when tg_op = 'INSERT' then new.event_id else old.event_id end for no key update;
  if tg_op = 'INSERT' then
    update public.batches set reserved = reserved + new.quantity, held = held + new.quantity where id = new.batch_id;
  else
    update public.batches set reserved = greatest(0, reserved - old.quantity), held = greatest(0, held - old.quantity) where id = old.batch_id;
  end if;
  return null;
end $$;
create trigger place_holds_count after insert or delete on private.place_holds for each row execute function private.trg_place_hold();

-- Una tanda copiada a otra fecha (o a la de prueba) nace sin lugares guardados. Desde la API nadie cambia ese número a mano.
create function private.trg_batch_held() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.held := 0;
  elsif current_user in ('anon', 'authenticated') then new.held := old.held; end if;
  return new;
end $$;
create trigger batches_held before insert or update of held on public.batches for each row execute function private.trg_batch_held();

create function private.event_over(p_event uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events e where e.id = p_event
    and (e.status = 'finalizado' or (not e.is_sandbox and private.event_end(e.starts_at, e.ends_at) <= now())))
$$;

-- ¿Todavía se puede entrar con una tanda "hasta las HH:MM"? En la fiesta de prueba no se mira la hora.
create function private.entry_open(p_event uuid, p_until text) returns boolean language sql stable security definer set search_path = '' as $$
  select p_until is null or coalesce((select e.is_sandbox or private.night_deadline(e.starts_at, p_until) > now() from public.events e where e.id = p_event), true)
$$;

-- Todo lo que se entrega con una entrada: ella y lo que lleva sí o sí. Si hay algo para elegir, no se puede resolver sin la persona.
create function private.bundle_lines(p_event uuid, p_type uuid, p_quantity integer) returns table (type_id uuid, qty integer, included boolean, extra boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_t public.ticket_types; r jsonb;
begin
  select * into v_t from public.ticket_types where id = p_type and event_id = p_event;
  if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
  for r in select value from jsonb_array_elements(v_t.choices) loop
    if (select count(*) from public.ticket_types t where t.event_id = p_event and t.sector = 'extra' and t.archived_at is null and t.active and r->'options' ? t.id::text) > 1 then
      raise exception '% lleva una elección (%): por ahora solo se puede comprar en la web, donde la persona elige.', v_t.name, r->>'title' using errcode = '22023';
    end if;
  end loop;
  return query select p_type, p_quantity, false, false
    union all select c.type_id, c.qty, c.included, true from private.choice_lines(p_event, jsonb_build_array(jsonb_build_object('ticket_type_id', p_type, 'quantity', p_quantity))) c;
end $$;

-- Guarda el lugar de una entrada y de todo lo que lleva, o no guarda nada (error 22023).
create function private.hold_places(p_event uuid, p_type uuid, p_quantity integer, p_batch uuid default null, p_link uuid default null, p_goal uuid default null, p_promoter uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v record; v_batch uuid; v_left integer;
begin
  perform 1 from public.events where id = p_event for no key update;
  for v in select l.type_id, sum(l.qty)::int as qty, l.extra from private.bundle_lines(p_event, p_type, p_quantity) l group by 1, 3 order by 3, 1 loop
    select b.id into v_batch from public.batches b
     where b.ticket_type_id = v.type_id and b.sold + b.reserved + v.qty <= b.quota
       and (p_batch is null or v.extra or b.id = p_batch) and private.entry_open(p_event, b.entry_until)
     -- Si nadie eligió la tanda, primero las que no tienen hora límite: el que gana no sabe que tendría que llegar temprano.
     order by (b.entry_until is not null), b.sort_order, b.id limit 1 for update;
    if not found then
      select coalesce(max(b.quota - b.sold - b.reserved), 0) into v_left from public.batches b
       where b.ticket_type_id = v.type_id and (p_batch is null or v.extra or b.id = p_batch) and private.entry_open(p_event, b.entry_until);
      raise exception 'No quedan lugares de %: hacen falta % y hay %.', (select t.name from public.ticket_types t where t.id = v.type_id), v.qty, v_left using errcode = '22023';
    end if;
    insert into private.place_holds (event_id, goal_id, promoter_id, link_id, ticket_type_id, batch_id, quantity, included)
    values (p_event, p_goal, p_promoter, p_link, v.type_id, v_batch, v.qty, v.extra);
  end loop;
end $$;

-- "Vaso + abanico": lo que viene con el regalo, además de la entrada.
create function private.held_extras(p_link uuid) returns text language sql stable security definer set search_path = '' as $$
  select string_agg(case when h.quantity > 1 then h.quantity || ' × ' else '' end || t.name, ', ' order by t.sort_order)
    from private.place_holds h join public.ticket_types t on t.id = h.ticket_type_id where h.link_id = p_link and h.included
$$;

-- Puntos para los premios de entrada (decisión 021): cada entrada individual vale 1 y cada promo de grupo vale 2, sea de 2 o de 5
-- (por compra; alcanza con que quede válida, o haya ingresado, al menos una de sus personas).
create function private.reward_points(p_event uuid, p_basis text) returns table (promoter_id uuid, points integer)
language sql stable security definer set search_path = '' as $$
  select x.promoter_id, sum(case when x.per_unit > 1 then 2 * ceil(x.n::numeric / x.per_unit) else x.n end)::int
    from (
      select t.promoter_id, greatest(1, tt.people_per_unit) as per_unit, count(*) as n
        from public.tickets t join public.ticket_types tt on tt.id = t.ticket_type_id join public.batches b on b.id = t.batch_id
        join public.orders o on o.id = t.order_id
       where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
         and tt.commission_pct is null and tt.sector <> 'extra' and not b.free and (p_basis <> 'ingresadas' or t.status = 'usada')
       group by t.promoter_id, t.order_id, tt.id, tt.people_per_unit
    ) x group by 1
$$;

-- Deja guardado el lugar de cada premio ganado y sin canjear, y suelta el de los que ya no corresponden. Si el objetivo cuenta
-- "ingresadas", el lugar se guarda desde la venta: esa noche ya sería tarde.
create function private.sync_goal_holds(p_event uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v record; v_due jsonb; v_over boolean;
begin
  if not exists (select 1 from public.promoter_goals g where g.event_id = p_event and g.reward_ticket_type_id is not null) then return; end if;
  -- De a uno por fecha: dos ventas a la vez que juntas llegan al premio tienen que verse.
  perform 1 from public.events where id = p_event for no key update;
  v_over := private.event_over(p_event);
  select coalesce(jsonb_agg(jsonb_build_object('g', g.id, 'p', s.promoter_id, 't', g.reward_ticket_type_id, 'q', g.reward_quantity) order by g.min_count, s.promoter_id), '[]'::jsonb) into v_due
    from public.promoter_goals g
    join private.reward_points(p_event, 'pagadas') s on s.points >= g.min_count and (g.promoter_id is null or g.promoter_id = s.promoter_id)
    join public.ticket_types t on t.id = g.reward_ticket_type_id and t.archived_at is null
   where g.event_id = p_event and g.active and not v_over
     and exists (select 1 from public.event_roles r where r.event_id = p_event and r.user_id = s.promoter_id and r.role = 'rrpp' and r.active)
     and not exists (select 1 from public.goal_awards a where a.goal_id = g.id and a.promoter_id = s.promoter_id);
  delete from private.place_holds h where h.event_id = p_event and h.goal_id is not null
     and not exists (select 1 from jsonb_array_elements(v_due) d where (d->>'g')::uuid = h.goal_id and (d->>'p')::uuid = h.promoter_id);
  -- Un premio guardado en una tanda "hasta las 00:00" que ya cerró no sirve: se suelta entero y abajo busca otra (o queda pendiente, con aviso).
  delete from private.place_holds h where h.event_id = p_event and h.goal_id is not null and exists (select 1 from private.place_holds x join public.batches b on b.id = x.batch_id
    where x.goal_id = h.goal_id and x.promoter_id = h.promoter_id and not private.entry_open(p_event, b.entry_until));
  for v in select (d->>'g')::uuid as goal, (d->>'p')::uuid as promoter, (d->>'t')::uuid as type, (d->>'q')::int as qty from jsonb_array_elements(v_due) d loop
    continue when exists (select 1 from private.place_holds h where h.goal_id = v.goal and h.promoter_id = v.promoter and h.batch_id is not null);
    begin
      perform private.hold_places(p_event, v.type, v.qty, p_goal => v.goal, p_promoter => v.promoter);
      delete from private.place_holds h where h.goal_id = v.goal and h.promoter_id = v.promoter and h.batch_id is null;
    exception when sqlstate '22023' or check_violation then
      -- Sin lugar: queda anotado (avisa a los dueños) y se vuelve a intentar cada vez que corre expire_reservations.
      insert into private.place_holds (event_id, goal_id, promoter_id, ticket_type_id, quantity)
      select p_event, v.goal, v.promoter, v.type, v.qty
       where not exists (select 1 from private.place_holds h where h.goal_id = v.goal and h.promoter_id = v.promoter);
    end;
  end loop;
end $$;

-- Al final de la operación, cuando los QR ya están emitidos o anulados. Un problema acá no puede frenar un pago: se avisa en el
-- registro y expire_reservations lo vuelve a intentar.
create function private.trg_order_goal_holds() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.sync_goal_holds(new.event_id);
  return null;
exception when others then
  raise warning 'sync_goal_holds %: % %', new.event_id, sqlstate, sqlerrm;
  return null;
end $$;
create constraint trigger orders_goal_holds after update of status on public.orders deferrable initially deferred for each row
  when (new.promoter_id is not null and old.status is distinct from new.status and (old.status = 'pagada' or new.status = 'pagada'))
  execute function private.trg_order_goal_holds();

create function private.trg_goal_check() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.active and new.reward_ticket_type_id is not null then perform 1 from private.bundle_lines(new.event_id, new.reward_ticket_type_id, new.reward_quantity); end if;
  return new;
exception when sqlstate '22023' then
  -- Al copiar una fecha, un objetivo viejo que ya no se puede dar no frena la fecha nueva: se copia pausado.
  if tg_op = 'INSERT' and coalesce(current_setting('mc.copiando_fecha', true), '') = '1' then new.active := false; return new; end if;
  raise;
end $$;
create trigger promoter_goals_check before insert or update of reward_ticket_type_id, active on public.promoter_goals for each row execute function private.trg_goal_check();

create function private.trg_goal_holds() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.reward_ticket_type_id, new.reward_quantity) is distinct from (old.reward_ticket_type_id, old.reward_quantity) then
    delete from private.place_holds where goal_id = new.id;
  end if;
  perform private.sync_goal_holds(new.event_id);
  return null;
end $$;
create trigger promoter_goals_holds after insert or update on public.promoter_goals for each row execute function private.trg_goal_holds();

-- El aforo y los topes por sector no bajan de lo ya vendido, reservado o guardado. Subirlos o no tocarlos nunca se frena.
create function private.guard_capacity() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_all bigint; v_sector text; v_used bigint; v_new int; v_old int;
begin
  if new.capacity >= old.capacity and new.settings->'sector_capacity' is not distinct from old.settings->'sector_capacity' then return new; end if;
  select coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit), 0) into v_all
    from public.batches b join public.ticket_types t on t.id = b.ticket_type_id where t.event_id = new.id and t.sector <> 'extra';
  if new.capacity < old.capacity and v_all > new.capacity then
    raise exception 'El aforo no puede ser menor a %: son los lugares ya vendidos o reservados.', v_all using errcode = '22023';
  end if;
  foreach v_sector in array array['comun', 'vip'] loop
    v_new := nullif(new.settings->'sector_capacity'->>v_sector, '')::int; v_old := nullif(old.settings->'sector_capacity'->>v_sector, '')::int;
    continue when v_new is null or v_new >= v_old;
    select coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit), 0) into v_used
      from public.batches b join public.ticket_types t on t.id = b.ticket_type_id where t.event_id = new.id and t.sector = v_sector;
    if v_used > v_new then
      raise exception 'Los lugares % no pueden ser menos de %: ya están vendidos o reservados.', case v_sector when 'vip' then 'del VIP' else 'de la sala común' end, v_used using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;
create trigger events_guard_capacity before update of capacity, settings on public.events for each row execute function private.guard_capacity();

-- Devuelve al cupo lo de una compra que se cae, menos lo que ya se usó o se entregó (un vaso en la mano no vuelve al stock).
create function private.return_places(p_order uuid) returns void language sql security definer set search_path = '' as $$
  update public.batches b set sold = greatest(0, b.sold - greatest(0, i.q - i.used))
    from (select x.batch_id, sum(x.quantity)::int as q,
            (select ceil(count(*)::numeric / greatest(1, max(t.people_per_unit))) from public.tickets k join public.ticket_types t on t.id = k.ticket_type_id
              where k.order_id = p_order and k.batch_id = x.batch_id and k.status = 'usada')::int as used
            from public.order_items x where x.order_id = p_order group by x.batch_id) i
   where b.id = i.batch_id
$$;

revoke all on function private.trg_place_hold(), private.trg_batch_held(), private.event_over(uuid), private.entry_open(uuid, text), private.bundle_lines(uuid, uuid, integer),
  private.hold_places(uuid, uuid, integer, uuid, uuid, uuid, uuid), private.held_extras(uuid), private.reward_points(uuid, text), private.sync_goal_holds(uuid),
  private.trg_order_goal_holds(), private.trg_goal_check(), private.trg_goal_holds(), private.guard_capacity(), private.return_places(uuid) from public, anon, authenticated;

-- ── Funciones que ya existían ──

CREATE OR REPLACE FUNCTION public.promoter_board(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada' and tt.sector <> 'extra'
     group by 1
  ), puntos as (
    select * from private.reward_points(p_event, v_basis)
  ), vip as (
    select o.promoter_id, coalesce(sum(i.quantity) filter (where tt.sector <> 'extra'), 0) as units,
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
      'next_goal', g.next_goal, 'reward_points', g.reward_points, 'me', g.user_id = auth.uid(),
      -- Premios ganados y sin canjear que ya tienen su lugar guardado.
      'held_goals', (select coalesce(jsonb_agg(distinct h.goal_id), '[]'::jsonb) from private.place_holds h where h.event_id = p_event and h.promoter_id = g.user_id and h.batch_id is not null))
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'next_reward', g.next_reward,
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'over', private.event_over(p_event), 'rows', v_rows);
end $function$;

CREATE OR REPLACE FUNCTION public.claim_goal_reward(p_goal uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_g promoter_goals; v_row jsonb; v_board jsonb; v_count int; v_b uuid; v_l uuid; v_order uuid;
begin
  -- La fecha primero, siempre: el mismo orden que las ventas (que guardan premios), para que no se traben entre sí.
  perform 1 from events where id = (select event_id from promoter_goals where id = p_goal) for no key update;
  select * into v_g from promoter_goals where id=p_goal;
  if not found or auth.uid() is null or not private.has_role(v_g.event_id,'rrpp') or not v_g.active
    or (v_g.promoter_id is not null and v_g.promoter_id<>auth.uid()) then raise exception 'No podés reclamar este objetivo.' using errcode='42501'; end if;
  select order_id into v_order from goal_awards where goal_id=p_goal and promoter_id=auth.uid();
  if found then return v_order; end if;
  if private.event_over(v_g.event_id) then raise exception 'La fiesta ya terminó: el premio no se puede canjear.' using errcode = 'MC113'; end if;
  if v_g.reward_ticket_type_id is null then raise exception 'Este objetivo no tiene un premio de entrada o mesa.' using errcode = '22023'; end if;
  if not exists(select 1 from ticket_types where id=v_g.reward_ticket_type_id and event_id=v_g.event_id and archived_at is null) then raise exception 'El premio ya no está disponible.' using errcode = 'MC110'; end if;
  v_board := promoter_board(v_g.event_id);
  select value into v_row from jsonb_array_elements(v_board->'rows') where (value->>'promoter_id')::uuid=auth.uid();
  v_count := coalesce((v_row->>'reward_points')::int,0);
  if v_count<v_g.min_count then raise exception 'Todavía no alcanzaste este objetivo.' using errcode = 'MC109'; end if;
  insert into benefits(event_id,title,kind,ticket_type_id,quantity)
    values(v_g.event_id,'Premio por '||v_g.min_count||' entradas','entrada',v_g.reward_ticket_type_id,v_g.reward_quantity) returning id into v_b;
  insert into benefit_links(benefit_id,event_id,claimed_by,claimed_at) values(v_b,v_g.event_id,auth.uid(),now()) returning id into v_l;
  -- El lugar que tenía guardado el premio pasa a este canje.
  delete from private.place_holds where goal_id = p_goal and promoter_id = auth.uid() and batch_id is null;
  update private.place_holds set goal_id = null, promoter_id = null, link_id = v_l where goal_id = p_goal and promoter_id = auth.uid();
  perform redeem_benefit(v_l);
  select order_id into v_order from benefit_links where id=v_l;
  insert into goal_awards(goal_id,promoter_id,order_id) values(p_goal,auth.uid(),v_order);
  perform private.audit(v_g.event_id,'objetivo.premio','goal',p_goal::text,jsonb_build_object('order_id',v_order));
  return v_order;
end $function$;

CREATE OR REPLACE FUNCTION public.redeem_benefit(p_link uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_l benefit_links; v_b benefits; v_p profiles; v_order uuid; v_ticket tickets; v_w uuid; v_line record; v_lines jsonb; v_moved boolean := false;
begin
  perform 1 from events where id = (select event_id from benefit_links where id = p_link and claimed_by = auth.uid()) for no key update;
  select * into v_l from benefit_links where id = p_link and claimed_by = auth.uid() for update;
  if not found then raise exception 'Este beneficio no es tuyo.' using errcode = '42501'; end if;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.redeemed_at is not null then return jsonb_build_object('ok', true, 'repetido', true, 'order_id', v_l.order_id); end if;
  select * into v_b from benefits where id = v_l.benefit_id;
  select * into v_p from profiles where id = auth.uid();
  if private.event_over(v_l.event_id) then raise exception 'La fiesta ya terminó: este beneficio no se puede canjear.' using errcode = 'MC113'; end if;

  if v_b.kind = 'entrada' then
    if regexp_replace(coalesce(v_p.dni, ''), '[^0-9]', '', 'g') !~ '^[0-9]{7,8}$' then
      raise exception 'Completá tu DNI en tu cuenta para sacar la entrada.' using errcode = '22023'; end if;
    -- Lo que se entrega es lo que se guardó al regalar (entrada y lo que lleva). Un regalo viejo, sin lugar guardado, lo busca ahora.
    if not exists (select 1 from private.place_holds where link_id = v_l.id) then
      perform private.hold_places(v_l.event_id, v_b.ticket_type_id, v_b.quantity, v_b.batch_id, p_link => v_l.id);
    end if;
    if exists (select 1 from private.place_holds h join batches b on b.id = h.batch_id where h.link_id = v_l.id and not private.entry_open(v_l.event_id, b.entry_until)) then
      -- Pasó la hora de su tanda. Si nadie eligió esa tanda y hay otra con lugar, pasa a esa.
      if v_b.batch_id is null then
        begin
          delete from private.place_holds where link_id = v_l.id;
          perform private.hold_places(v_l.event_id, v_b.ticket_type_id, v_b.quantity, null, p_link => v_l.id);
          v_moved := true;
        exception when sqlstate '22023' then null;
        end;
      end if;
      if not v_moved then raise exception 'Esta entrada era para entrar más temprano: ya pasó su hora límite.' using errcode = 'MC114'; end if;
    end if;
    v_order := gen_random_uuid();
    insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, fees, total,
                        reserved_until, created_by, short_code, pay_method)
    values (v_order, v_l.event_id, auth.uid(), v_p.name, regexp_replace(v_p.dni, '[^0-9]', '', 'g'), v_p.email, 'online', 'pendiente', 0, 0, 0,
            now() + interval '5 minutes', auth.uid(), private.new_short_code(), 'beneficio');
    -- El lugar pasa de guardado a reservado por esta compra a $0, en la misma operación: nadie se lo puede llevar en el medio.
    with d as (delete from private.place_holds where link_id = v_l.id returning *) select jsonb_agg(to_jsonb(d)) into v_lines from d;
    for v_line in select * from jsonb_populate_recordset(null::private.place_holds, v_lines) loop
      update batches set reserved = reserved + v_line.quantity where id = v_line.batch_id;
      insert into order_items (order_id, batch_id, ticket_type_id, quantity, included, chosen, unit_price, unit_fee)
      values (v_order, v_line.batch_id, v_line.ticket_type_id, v_line.quantity, v_line.included, case when v_line.included then v_line.quantity else 0 end, 0, 0);
    end loop;
    perform confirm_payment(v_order, 'BENEFICIO-' || v_l.token, true);
    update benefit_links set redeemed_at = now(), order_id = v_order where id = v_l.id;
  elsif v_b.kind = 'saldo' then
    select * into v_ticket from tickets where owner_id = auth.uid() and event_id = v_l.event_id and status = 'valida'
       and not exists (select 1 from ticket_types tt where tt.id = tickets.ticket_type_id and tt.sector = 'extra')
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
end $function$;

CREATE OR REPLACE FUNCTION public.claim_benefit(p_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_l benefit_links; v_until timestamptz;
begin
  if auth.uid() is null then raise exception 'Ingresá para reclamar tu beneficio.' using errcode = '28000'; end if;
  select l.* into v_l from benefit_links l where l.token = p_token for update;
  if not found then raise exception 'Ese link no existe.' using errcode = '22023'; end if;
  select claim_until into v_until from benefits where id = v_l.benefit_id;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.claimed_by = auth.uid() then return v_l.id; end if;
  if v_l.claimed_by is not null then raise exception 'Este link ya lo reclamó otra persona.' using errcode = '22023'; end if;
  if private.event_over(v_l.event_id) then raise exception 'La fiesta ya terminó: este beneficio no se puede reclamar.' using errcode = 'MC113'; end if;
  if v_until is not null and v_until < now() then raise exception 'Se venció el plazo para reclamarlo.' using errcode = '22023'; end if;
  update benefit_links set claimed_by = auth.uid(), claimed_at = now() where id = v_l.id;
  perform private.audit(v_l.event_id, 'beneficio.reclamar', 'benefit_link', v_l.id::text, '{}'::jsonb);
  return v_l.id;
end $function$;

CREATE OR REPLACE FUNCTION public.benefit_preview(p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select jsonb_build_object('title', b.title, 'kind', b.kind, 'quantity', b.quantity, 'amount', b.amount, 'pct', b.pct,
      'type_name', tt.name, 'includes', private.held_extras(l.id), 'product_name', bp.name,
      'state', case when l.revoked then 'anulado' when l.redeemed_at is null and private.event_over(l.event_id) then 'terminado' when l.claimed_by is not null then 'reclamado'
                    when b.claim_until is not null and b.claim_until < now() then 'vencido' else 'disponible' end,
      'mine', l.claimed_by = auth.uid())
      from benefit_links l join benefits b on b.id = l.benefit_id
      left join ticket_types tt on tt.id = b.ticket_type_id left join bar_products bp on bp.id = b.product_id
     where l.token = p_token), jsonb_build_object('state', 'no_existe'));
$function$;

CREATE OR REPLACE FUNCTION private.create_benefit_core(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid DEFAULT NULL::uuid, p_quantity integer DEFAULT 1, p_amount integer DEFAULT NULL::integer, p_product uuid DEFAULT NULL::uuid, p_pct integer DEFAULT NULL::integer, p_category text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_claim_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_batch uuid DEFAULT NULL::uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_id uuid; v_link uuid; v_tokens text[] := '{}'; v_t text; i int;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede crear beneficios.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_title, ''))) < 3 then raise exception 'Poné un nombre (ej. Sorteo historia 25/10).' using errcode = '22023'; end if;
  if p_links is null or p_links < 1 or p_links > 200 then raise exception 'Entre 1 y 200 links.' using errcode = '22023'; end if;
  if p_kind = 'entrada' and not exists (select 1 from ticket_types where id = p_ticket_type and event_id = p_event) then
    raise exception 'Elegí qué entrada se regala.' using errcode = '22023'; end if;
  if p_batch is not null and (p_kind <> 'entrada' or not exists (select 1 from batches where id = p_batch and ticket_type_id = p_ticket_type)) then
    raise exception 'Esa tanda no es de la entrada elegida.' using errcode = '22023'; end if;
  if private.event_over(p_event) then raise exception 'La fiesta ya terminó: no se pueden crear regalos.' using errcode = '22023'; end if;
  if p_kind = 'saldo' and coalesce(p_amount, 0) <= 0 then raise exception 'Poné el monto de saldo.' using errcode = '22023'; end if;
  if p_kind = 'producto' and not exists (select 1 from bar_products where id = p_product and event_id = p_event) then
    raise exception 'Elegí el producto de la carta.' using errcode = '22023'; end if;
  if p_kind = 'descuento' and coalesce(p_pct, 0) = 0 and coalesce(p_amount, 0) = 0 then
    raise exception 'Poné el %% o el monto de descuento.' using errcode = '22023'; end if;
  insert into benefits (event_id, title, kind, ticket_type_id, quantity, amount, product_id, pct, category, note, claim_until, batch_id)
  values (p_event, btrim(p_title), p_kind, p_ticket_type, greatest(coalesce(p_quantity, 1), 1), p_amount, p_product, p_pct,
          nullif(p_category, ''), nullif(p_note, ''), p_claim_until, p_batch)
  returning id into v_id;
  for i in 1 .. p_links loop
    insert into benefit_links (benefit_id, event_id) values (v_id, p_event) returning token, id into v_t, v_link;
    if p_kind = 'entrada' then
      -- Un link mandado es una promesa: su lugar (y lo que lleva la entrada) queda guardado desde ahora.
      begin
        perform private.hold_places(p_event, p_ticket_type, greatest(coalesce(p_quantity, 1), 1), p_batch, p_link => v_link);
      exception when sqlstate '22023' then
        raise exception '%', case when i = 1 then sqlerrm else format('Hay lugar para %s de los %s links. %s', i - 1, p_links, sqlerrm) end using errcode = '22023';
      end;
    end if;
    v_tokens := v_tokens || v_t;
  end loop;
  perform private.audit(p_event, 'beneficio.crear', 'benefit', v_id::text, jsonb_build_object('links', p_links, 'tipo', p_kind));
  return v_tokens;
end $function$;

revoke all on function private.create_benefit_core(uuid, text, text, integer, uuid, integer, integer, uuid, integer, text, text, timestamp with time zone, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_benefit(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid DEFAULT NULL::uuid, p_quantity integer DEFAULT 1, p_amount integer DEFAULT NULL::integer, p_product uuid DEFAULT NULL::uuid, p_pct integer DEFAULT NULL::integer, p_category text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_claim_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS text[]
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$ select private.create_benefit_core(p_event, p_title, p_kind, p_links, p_ticket_type, p_quantity, p_amount, p_product, p_pct, p_category, p_note, p_claim_until) $function$;

CREATE OR REPLACE FUNCTION public.create_benefit_v2(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid DEFAULT NULL::uuid, p_quantity integer DEFAULT 1, p_amount integer DEFAULT NULL::integer, p_product uuid DEFAULT NULL::uuid, p_pct integer DEFAULT NULL::integer, p_category text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_claim_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_batch uuid DEFAULT NULL::uuid)
 RETURNS text[]
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$ select private.create_benefit_core(p_event, p_title, p_kind, p_links, p_ticket_type, p_quantity, p_amount, p_product, p_pct, p_category, p_note, p_claim_until, p_batch) $function$;

CREATE OR REPLACE FUNCTION public.revoke_benefit_link(p_link uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_ev uuid;
begin
  select event_id into v_ev from benefit_links where id = p_link;
  if v_ev is null or not private.is_owner(v_ev) then raise exception 'Solo un dueño puede anular beneficios.' using errcode = '42501'; end if;
  perform 1 from events where id = v_ev for no key update;
  update benefit_links set revoked = true where id = p_link and redeemed_at is null;
  delete from private.place_holds where link_id = p_link and exists (select 1 from benefit_links l where l.id = p_link and l.revoked);
  perform private.audit(v_ev, 'beneficio.anular', 'benefit_link', p_link::text, '{}'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.owner_pay_promoter_credit(p_event uuid, p_promoter uuid, p_amount integer, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_owed int; v_id uuid; v_benefit uuid; v_link uuid; v_token text; v_name text;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar pagos.' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El monto tiene que ser mayor a 0.' using errcode = '22023'; end if;
  if private.event_over(p_event) then raise exception 'La fiesta ya terminó: ese consumo no se podría usar. Pagale en plata.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('rrpp:payout:' || p_event::text || ':' || p_promoter::text, 0));
  select coalesce((x->>'owed')::int, 0) into v_owed
    from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
  if v_owed is null then raise exception 'Esa pública no figura en la liquidación.' using errcode = '22023'; end if;
  if p_amount > v_owed then raise exception 'Se le debe % y estás registrando %: no se puede pagar de más.', v_owed, p_amount using errcode = '22023'; end if;
  select coalesce(nullif(btrim(name), ''), 'Pública') into v_name from profiles where id = p_promoter;

  insert into benefits (event_id, title, kind, quantity, amount, note)
  values (p_event, 'Pago en consumo · ' || coalesce(v_name, 'Pública'), 'saldo', 1, p_amount, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_benefit;
  insert into benefit_links (benefit_id, event_id, claimed_by, claimed_at)
  values (v_benefit, p_event, p_promoter, now()) returning id, token into v_link, v_token;

  insert into promoter_payouts (event_id, promoter_id, amount, note, method, benefit_id)
  values (p_event, p_promoter, p_amount, nullif(btrim(coalesce(p_note, '')), ''), 'consumo', v_benefit) returning id into v_id;
  perform private.audit(p_event, 'liquidacion.pago_consumo', 'promoter_payouts', v_id::text,
    jsonb_build_object('pública', p_promoter, 'monto', p_amount, 'debía', v_owed, 'beneficio', v_benefit));
  return jsonb_build_object('payout_id', v_id, 'benefit_id', v_benefit, 'link_id', v_link, 'token', v_token);
end $function$;

CREATE OR REPLACE FUNCTION public.cash_sale(p_event uuid, p_ticket_type uuid, p_quantity integer, p_buyer jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_uid uuid := auth.uid(); v_p promoters; v_batch batches; v_type ticket_types;
  v_line record; v_extra batches; v_extras jsonb := '[]'::jsonb; v_owed int; v_amount int; v_order uuid; v_buyer uuid; v_parent uuid; v_owner boolean;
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

  perform 1 from events where id = p_event for no key update;
  select * into v_type from ticket_types where id = p_ticket_type and event_id = p_event and archived_at is null;
  if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_type.max_per_order then raise exception 'Podés vender hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;
  if not v_owner and coalesce((select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
      where i.ticket_type_id = p_ticket_type and o.status in ('pendiente', 'pagada') and o.buyer_dni = v_dni), 0) + p_quantity > v_type.max_per_order then
    raise exception 'El máximo por persona de % es %: ese DNI ya tiene entradas.', v_type.name, v_type.max_per_order using errcode = '22023';
  end if;
  select * into v_batch from batches
   where ticket_type_id = p_ticket_type and sold + reserved < quota
     and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now()) and private.entry_open(p_event, entry_until)
   order by sort_order limit 1 for update;
  if not found or v_batch.quota - v_batch.sold - v_batch.reserved < p_quantity then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;

  v_amount := v_batch.price * p_quantity;
  -- Lo que la entrada lleva sí o sí sale del mismo stock que en la web, y se cobra solo si va aparte.
  for v_line in select l.type_id, l.included, sum(l.qty)::int as qty from private.bundle_lines(p_event, p_ticket_type, p_quantity) l where l.extra group by 1, 2 order by 2, 1 loop
    select * into v_extra from batches where ticket_type_id = v_line.type_id and sold + reserved + v_line.qty <= quota
       and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now()) order by sort_order limit 1 for update;
    if not found then raise exception 'No alcanza el stock de % para esta venta.', (select name from ticket_types where id = v_line.type_id) using errcode = '22023'; end if;
    update batches set reserved = reserved + v_line.qty where id = v_extra.id;
    v_extras := v_extras || jsonb_build_object('batch', v_extra.id, 'type', v_line.type_id, 'qty', v_line.qty, 'included', v_line.included, 'price', case when v_line.included or v_extra.free then 0 else v_extra.price end);
    if not v_line.included and not v_extra.free then v_amount := v_amount + v_extra.price * v_line.qty; end if;
  end loop;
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
  insert into order_items (order_id, batch_id, ticket_type_id, quantity, included, chosen, unit_price, unit_fee)
    select v_order, (x->>'batch')::uuid, (x->>'type')::uuid, (x->>'qty')::int, (x->>'included')::boolean, (x->>'qty')::int, (x->>'price')::int, 0 from jsonb_array_elements(v_extras) x;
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
end $function$;

CREATE OR REPLACE FUNCTION public.create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text DEFAULT NULL::text, p_coupon text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_chosen int;
  v_order uuid := gen_random_uuid();
  v_uid uuid := p_user;
  v_owner boolean;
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

  select * into v_ev from events where id = p_event for no key update;
  if found and (v_ev.status = 'finalizado' or (not v_ev.is_sandbox and private.event_end(v_ev.starts_at, v_ev.ends_at) <= clock_timestamp())) then
    raise exception 'La fecha ya terminó.' using errcode = '22023';
  end if;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  -- El rol sale de la base y del usuario verificado por crear-pago, no del navegador.
  select exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.role = 'owner' and r.active) into v_owner;
  -- El owner puede probar la compra aunque la venta no esté abierta.
  if not v_owner and v_ev.status::text <> 'en_venta' and not (v_ev.status::text in ('borrador', 'pausada') and exists (
       select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.active and r.role not in ('cliente', 'invitado'))) then
    raise exception 'La venta no está abierta.' using errcode = '22023';
  end if;
  if not v_owner and exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No podemos procesar esta compra. Escribinos si creés que es un error.' using errcode = '42501';
  end if;
  if not v_owner and (select count(*) from orders where event_id = p_event and buyer_id = v_uid and status = 'pendiente') >= 3 then
    raise exception 'Ya tenés compras sin terminar. Pagalas o esperá a que se liberen.' using errcode = '22023';
  end if;

  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active and r.role in ('rrpp', 'organizador')) for share of p;
  if nullif(btrim(p_promoter_code), '') is not null and v_promoter is null and nullif(p_buyer->>'sales_link_token', '') is null then
    raise exception 'Este código de pública no está disponible. Podés continuar sin código.' using errcode='MC101';
  end if;
  if v_promoter is not null and not (select p.can_sell from promoters p where p.user_id=v_promoter and p.event_id=p_event) then
    raise exception 'Este código de pública tiene las ventas deshabilitadas. Podés continuar sin código.' using errcode='MC101';
  end if;

  insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status,
                      subtotal, fees, total, reserved_until, created_by, short_code, vibe)
  values (v_order, p_event, v_uid, v_name, v_dni, v_email, v_promoter, 'online', 'pendiente',
          0, 0, 0, now() + make_interval(mins => coalesce((v_ev.settings->>'reservation_minutes')::int, 15)), v_uid,
          private.new_short_code(), v_vibe);

  -- Renglón por renglón: después se suma lo suelto con lo elegido, y una cantidad negativa restaría adicionales obligatorios.
  if exists (select 1 from jsonb_array_elements(p_items) x where coalesce(x->>'quantity', '') !~ '^[1-9][0-9]{0,3}$') then
    raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
  for v_line in
    -- `loose`: unidades compradas sueltas. El resto son las elegidas en "Elegí tu…" (decisión 023): las que vienen incluidas
    -- van en su propio renglón a $0. En esta compra solo lo suelto se compara con el máximo por persona del adicional.
    select l.type_id, l.included, sum(l.qty) as qty, coalesce(sum(l.qty) filter (where not l.chosen), 0) as loose
      from (select (x->>'ticket_type_id')::uuid as type_id, (x->>'quantity')::numeric as qty, false as included, false as chosen
              from jsonb_array_elements(p_items) x
            union all
            select c.type_id, c.qty, c.included, true from private.choice_lines(p_event, p_items) c) l
     group by 1, 2 order by 2, 1
  loop
    if v_line.qty is null or v_line.qty <> trunc(v_line.qty) or v_line.qty < 1 then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_type from ticket_types where id = v_line.type_id and event_id = p_event and archived_at is null and (v_line.loose = 0 or sellable) and (v_line.loose = 0 or active or exists(
    select 1 from sales_links sl where sl.token::text=p_buyer->>'sales_link_token' and sl.event_id=p_event and sl.order_id is null and sl.expires_at>now()
      and exists(select 1 from jsonb_array_elements(sl.items) z where (z->>'ticketTypeId')::uuid=v_line.type_id)
  ));
    if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
    perform 1 from public.ticket_types where id = v_type.id for share;
    if not v_owner and v_line.loose > v_type.max_per_order then raise exception 'Podés comprar hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;
    if not v_owner and v_line.loose > 0 and nullif(p_buyer->>'sales_link_token', '') is null and coalesce((
         select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
          where i.ticket_type_id = v_type.id and o.status in ('pendiente', 'pagada')
            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + v_line.loose > v_type.max_per_order then
      raise exception 'El máximo por persona de % es %, y ya tenés %.', v_type.name, v_type.max_per_order, coalesce((
         select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
          where i.ticket_type_id = v_type.id and o.status in ('pendiente', 'pagada')
            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) using errcode = '22023';
    end if;

    -- Se toma de la tanda actual y, si no alcanza, se completa con las siguientes (las gratis no se mezclan).
    v_need := v_line.qty::int;
    v_chosen := (v_line.qty - v_line.loose)::int;
    for v_batch in select * from batches
       where ticket_type_id = v_type.id and sold + reserved < quota
         and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now()) and private.entry_open(p_event, entry_until)
       order by sort_order for update
    loop
      exit when v_need = 0;
      if v_batch.free and v_line.loose > 0 then
        -- Tanda gratis: tope por persona (DNI y cuenta), contando compras pendientes y pagadas.
        if not v_owner and (least(v_need, v_line.loose) > least(v_type.max_per_order, coalesce(v_batch.max_per_dni, v_type.max_per_order)) or coalesce((
             select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
              where i.batch_id = v_batch.id and o.status in ('pendiente', 'pagada')
                and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + least(v_need, v_line.loose) > least(v_type.max_per_order, coalesce(v_batch.max_per_dni, v_type.max_per_order))) then
          raise exception 'El QR gratis es uno por persona y ya tenés el tuyo.' using errcode = '22023';
        end if;
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        if v_take < v_need then raise exception 'Quedan % QR gratis.', v_take using errcode = '22023'; end if;
      else
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        if not v_line.included and not v_batch.free then v_all_free := false; end if;
      end if;
      update batches set reserved = reserved + v_take where id = v_batch.id;
      insert into order_items (order_id, batch_id, ticket_type_id, quantity, included, chosen, unit_price, unit_fee)
      values (v_order, v_batch.id, v_type.id, v_take, v_line.included, least(v_take, v_chosen),
              case when v_batch.free or v_line.included then 0 else v_batch.price end, case when v_batch.free or v_line.included then 0 else v_batch.service_fee end);
      if not v_batch.free and not v_line.included then
        v_sub  := v_sub  + v_batch.price * v_take;
        v_fees := v_fees + v_batch.service_fee * v_take;
      end if;
      v_chosen := v_chosen - least(v_take, v_chosen);
      v_need := v_need - v_take;
      exit when v_batch.free and v_line.loose > 0;
    end loop;
    if v_need = v_line.qty then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;
    if v_need > 0 then raise exception 'Quedan % de %.', v_line.qty - v_need, v_type.name using errcode = '22023'; end if;
  end loop;

  if p_coupon is not null and btrim(p_coupon) <> '' then
    select * into v_coupon from coupons where event_id = p_event and lower(code) = lower(btrim(p_coupon)) and active and uses + (select count(*) from orders oc where oc.event_id = p_event and oc.status = 'pendiente' and oc.reserved_until > now() and lower(oc.coupon_code) = lower(coupons.code)) < max_uses for update;
    if not found then raise exception 'El cupón no es válido o ya se usó.' using errcode = '22023'; end if;
    v_disc := case when v_coupon.kind = 'porcentaje' then (v_sub * least(v_coupon.value, 100)) / 100 else least(v_coupon.value, v_sub) end;
    update orders set coupon_code = v_coupon.code where id = v_order;
  end if;

  update orders set subtotal = v_sub - v_disc, fees = v_fees, total = v_sub - v_disc + v_fees,
                    pay_method = case when v_all_free then 'gratis' else pay_method end
   where id = v_order;
  if (select total from orders where id = v_order) <= 0 and not v_all_free then raise exception 'El total tiene que ser mayor a 0.' using errcode = '22023'; end if;
  return v_order;
end $function$;

CREATE OR REPLACE FUNCTION public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_uid uuid := auth.uid(); v_t ticket_types; v_b batches; v_i jsonb; v_q int; v_deposit int;
  v_total int := 0; v_now int := 0; v_items jsonb := '[]'; v_token uuid; v_seen uuid[] := '{}';
begin
  if v_uid is null or not (
    private.is_owner(p_event)
    or (p_promoter = v_uid and (private.has_role(p_event,'rrpp') or private.has_role(p_event,'organizador')))
    or (private.has_role(p_event,'organizador') and exists(select 1 from event_roles where event_id=p_event and user_id=p_promoter and parent_id=v_uid and role='rrpp' and active))
  ) then raise exception 'No podés crear links para esta pública.' using errcode='42501'; end if;
  perform 1 from promoters p where p.user_id=p_promoter and p.event_id=p_event and p.can_sell for share;
  if not found then raise exception 'Esta publica tiene las ventas deshabilitadas' using errcode='42501'; end if;
  if not exists(select 1 from promoters p join event_roles r on r.event_id=p.event_id and r.user_id=p.user_id
    where p.event_id=p_event and p.user_id=p_promoter and r.active and r.role in ('rrpp','organizador')) then
    raise exception 'La pública no tiene un código activo.' using errcode = 'MC108'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Elegí entre 1 y 20 productos.' using errcode = '22023'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_t from ticket_types where id=(v_i->>'ticketTypeId')::uuid and event_id=p_event and archived_at is null and sellable;
    if not found then raise exception 'Producto no disponible.' using errcode = 'MC106'; end if;
    -- La seña guarda un total fijo: con un adicional que se paga aparte el total depende de lo que se elija.
    if exists(select 1 from jsonb_array_elements(v_t.choices) r where not (r->>'included')::boolean) then
      raise exception '% lleva un adicional que se paga aparte: por ahora se vende desde la web, no por link de reserva.', v_t.name using errcode = 'MC112'; end if;
    if v_t.id=any(v_seen) then raise exception 'Producto repetido.' using errcode = '22023'; end if;
    v_seen := array_append(v_seen,v_t.id);
    v_q := (v_i->>'quantity')::int;
    if v_q is null or v_q < 1 or v_q > least(100,v_t.max_per_order) then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_b from batches where ticket_type_id=v_t.id and quota-sold-reserved >= v_q
      and (opens_at is null or opens_at<=now()) and (closes_at is null or closes_at>now()) and private.entry_open(p_event, entry_until) order by sort_order limit 1;
    if not found or v_b.free then raise exception 'La seña requiere un producto con precio y cupo disponible.' using errcode = '22023'; end if;
    v_deposit := coalesce((v_i->>'deposit')::int,v_b.price+v_b.service_fee);
    if v_deposit < v_b.price+v_b.service_fee and (v_t.kind not in ('mesa','vip') or not v_t.allow_deposit) then raise exception '% se paga completo: no admite seña.', v_t.name using errcode = 'MC107'; end if;
    if v_deposit <= v_b.service_fee or v_deposit > v_b.price+v_b.service_fee then raise exception 'La seña debe superar el cargo de servicio y no exceder el precio.' using errcode = '22023'; end if;
    v_total := v_total+(v_b.price+v_b.service_fee)*v_q;
    v_now := v_now+v_deposit*v_q;
    v_items := v_items || jsonb_build_array(jsonb_build_object('ticketTypeId',v_t.id,'quantity',v_q,'name',v_t.name,'fullAmount',(v_b.price+v_b.service_fee)*v_q));
  end loop;
  insert into sales_links(event_id,promoter_id,created_by,items,full_total,pay_now)
    values(p_event,p_promoter,v_uid,v_items,v_total,v_now) returning token into v_token;
  perform private.audit(p_event,'seña.link','sales_link',v_token::text,jsonb_build_object('total',v_total,'ahora',v_now));
  return v_token;
end $function$;

CREATE OR REPLACE FUNCTION public.event_sale_offer(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    where t.sector <> 'extra'
  ), rows as (
    select t.id as type_id, b.id as batch_id, b.price, b.service_fee, b.free,
      case when b.id is null or e.status <> 'en_venta' or now() >= private.event_end(e.starts_at, e.ends_at) then 0
      else greatest(0, least(t.max_per_order, b.quota - b.sold - b.reserved,
        case when t.sector = 'extra' then t.max_per_order else floor((e.capacity - o.total) / greatest(1, t.people_per_unit)) end,
        case when t.sector = 'extra' then t.max_per_order else floor((coalesce(nullif(e.settings->'sector_capacity'->>t.sector, '')::numeric, e.capacity)
          - case when t.sector = 'vip' then o.vip else o.common end) / greatest(1, t.people_per_unit)) end,
        case when b.free then coalesce(b.max_per_dni, 1) else t.max_per_order end)) end as max_units,
      -- Lugares que quedan en la fiesta y en el sector, para que la web sume las entradas de una misma compra (más de 60: no se dice).
      case when t.sector <> 'extra' and e.capacity - o.total <= 60 then greatest(0, e.capacity - o.total) end as people_left,
      case when t.sector <> 'extra' and coalesce(nullif(e.settings->'sector_capacity'->>t.sector, '')::numeric, e.capacity) - case when t.sector = 'vip' then o.vip else o.common end <= 60
        then greatest(0, coalesce(nullif(e.settings->'sector_capacity'->>t.sector, '')::numeric, e.capacity) - case when t.sector = 'vip' then o.vip else o.common end) end as sector_left,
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
        and private.entry_open(p_event, b.entry_until)
      order by b.sort_order, b.id limit 1
    ) b on true
    where t.active and t.sellable and t.archived_at is null
  )
  select case when not exists (select 1 from event) then null
    else coalesce((select jsonb_agg(jsonb_build_object(
      'typeId', type_id, 'batchId', batch_id, 'maxUnits', max_units,
      'price', case when free then 0 else price end,
      'fee', case when free then 0 else service_fee end,
      'reason', coalesce(reason, case when max_units = 0 then 'sin_cupo' end),
      'people', people_left, 'sector', sector_left
    ) order by type_id) from rows), '[]'::jsonb)
  end
$function$;

CREATE OR REPLACE FUNCTION public.confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o orders; v_i order_items; v_t ticket_types; v_b batches; v_w uuid; v_shared uuid; v_leader uuid; v_id uuid;
        v_credit int; v_people int; n int; m int; v_first text; v_tid uuid;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Orden inexistente' using errcode = 'MC501'; end if;
  if v_o.status = 'pagada' then return; end if;
  if v_o.status <> 'pendiente' then raise exception 'Orden no pendiente' using errcode = 'MC502'; end if;
  -- Siempre la fecha antes que las tandas, igual que al comprar: dos operaciones a la vez no se traban entre sí.
  perform 1 from events where id = v_o.event_id for no key update;

  for v_i in select * from order_items where order_id = p_order loop
    update batches set reserved = greatest(0, reserved - v_i.quantity),
                       sold = sold + case when p_approved then v_i.quantity else 0 end
     where id = v_i.batch_id;
  end loop;

  if not p_approved then
    update orders set status = 'expirada' where id = p_order;
    update sales_links set order_id = null where order_id = p_order;
    return;
  end if;

  update orders set status = 'pagada', paid_at = now(), mp_payment_id = p_mp_payment_id where id = p_order;
  update coupons set uses = least(uses + 1, max_uses) where event_id = v_o.event_id and code = v_o.coupon_code;
  perform private.issue_settled_order(p_order);
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, null, 'orden.pagada', 'order', p_order::text, jsonb_build_object('pago', p_mp_payment_id, 'total', v_o.total, 'medio', v_o.pay_method));
end $function$;

CREATE OR REPLACE FUNCTION public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o orders; v_i order_items; v_ok boolean := true; v_other_order uuid; v_needs_manual boolean := false;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;
  -- Siempre la fecha antes que las tandas, igual que al comprar: dos operaciones a la vez no se traban entre sí.
  perform 1 from events where id = v_o.event_id for no key update;
  perform private.refund_context(p_order, jsonb_build_object('origin', 'mercadopago',
    'method', case when p_payment_id like 'PRUEBA-%' then 'prueba' else 'mercadopago' end));

  if p_payment_id is not null then
    select order_id into v_other_order
      from payment_attempts
     where provider = 'mercadopago' and provider_payment_id = p_payment_id
     for update;
    if found and v_other_order <> p_order then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.identidad_invalida', 'orders', p_order::text,
              jsonb_build_object('mp_payment_id', p_payment_id, 'otra_orden', v_other_order));
      return 'pago_asociado_a_otra_orden';
    end if;

    insert into payment_attempts (provider_payment_id, order_id, event_id, status, amount, currency, approved_at, refunded_at)
    values (p_payment_id, p_order, v_o.event_id, p_status, coalesce(p_amount, 0), p_currency,
            case when p_status = 'approved' then now() end,
            case when p_status in ('refunded', 'charged_back') then now() end)
    on conflict (provider, provider_payment_id) do update set
      status = case
        when payment_attempts.status in ('refunded', 'charged_back') and excluded.status not in ('refunded', 'charged_back')
          then payment_attempts.status
        else excluded.status
      end,
      amount = excluded.amount,
      currency = excluded.currency,
      approved_at = coalesce(payment_attempts.approved_at, excluded.approved_at),
      refunded_at = coalesce(payment_attempts.refunded_at, excluded.refunded_at),
      updated_at = now();
  end if;

  if p_status = 'approved' then
    if p_payment_id is not null and v_o.mp_payment_id is not distinct from p_payment_id and v_o.status in ('expirada', 'anulada', 'reembolsada') then return 'repetido'; end if;
    if v_o.status = 'pagada' then
      if v_o.mp_payment_id = p_payment_id then return 'repetido'; end if;
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.duplicado', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'pago_principal', v_o.mp_payment_id, 'monto', p_amount, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.duplicado' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'pago_duplicado';
    end if;
    if round(p_amount) <> v_o.total or coalesce(p_currency, '') <> 'ARS' then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.monto_distinto', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'monto', p_amount, 'moneda', p_currency, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.monto_distinto' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'monto_distinto';
    end if;
    if v_o.status = 'expirada' then
      v_ok := not exists (select 1 from (select batch_id, sum(quantity) as q from order_items where order_id = p_order group by 1) i
        join batches b on b.id = i.batch_id where b.sold + b.reserved + i.q > b.quota);
      if v_ok then
        begin
          for v_i in select * from order_items where order_id = p_order loop
            update batches set reserved = reserved + v_i.quantity where id = v_i.batch_id;
          end loop;
        exception when sqlstate '22023' or check_violation then v_ok := false;
        end;
      end if;
      if not v_ok then
        update orders set status = 'anulada', mp_payment_id = p_payment_id where id = p_order;
        insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
        select v_o.event_id, null, 'pago.sin_cupo', 'orders', p_order::text,
               jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'accion', 'devolver el pago')
         where not exists (
           select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
             and a.action = 'pago.sin_cupo' and a.detail->>'mp_payment_id' = p_payment_id
         );
        return 'sin_cupo';
      end if;
      update orders set status = 'pendiente' where id = p_order;
    end if;
    if v_o.status not in ('pendiente', 'expirada') then return 'estado_' || v_o.status; end if;
    perform confirm_payment(p_order, p_payment_id, true);
    return 'aprobado';
  elsif p_status in ('rejected', 'cancelled') then
    return 'rechazado';
  elsif p_status in ('refunded', 'charged_back') then
    -- Solo el cobro que emitió las entradas puede invalidarlas.
    if v_o.status = 'pagada' and v_o.mp_payment_id = p_payment_id then
      if private.order_has_consumed_value(p_order) then
        v_needs_manual := true;
      else
        update orders set status = 'reembolsada' where id = p_order;
        update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
        update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
        perform private.return_places(p_order);
      end if;
      if v_needs_manual then
        insert into order_refund_reservations(order_id, payment_id, state)
        values (p_order, p_payment_id, 'manual')
        on conflict (order_id) do update set payment_id = excluded.payment_id, state = 'manual';
      else
        delete from order_refund_reservations where order_id = p_order and payment_id = p_payment_id;
      end if;
    end if;
    insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
    select v_o.event_id, null, 'pago.' || p_status, 'orders', p_order::text,
           jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total,
                              'pago_principal', v_o.mp_payment_id)
     where not exists (
       select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
         and a.action = 'pago.' || p_status and a.detail->>'mp_payment_id' = p_payment_id
     );
    return case when v_needs_manual then 'requiere_ajuste_manual' else 'devuelto' end;
  end if;
  return 'sin_cambios';
end $function$;

CREATE OR REPLACE FUNCTION public.mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o orders;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;
  -- Siempre la fecha antes que las tandas, igual que al comprar: dos operaciones a la vez no se traban entre sí.
  perform 1 from events where id = v_o.event_id for no key update;
  perform private.refund_context(p_order, jsonb_build_object('origin', 'panel', 'actor', p_actor,
    'method', case when p_payment_id like 'PRUEBA-%' then 'prueba' else 'mercadopago' end));
  if v_o.status = 'pagada' and p_payment_id = v_o.mp_payment_id then
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    update orders set status = 'reembolsada' where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    perform private.return_places(p_order);
    delete from order_refund_reservations where order_id = p_order and payment_id = p_payment_id;
  end if;
  update payment_attempts set status = 'refunded', refunded_at = coalesce(refunded_at, now()), updated_at = now()
   where provider = 'mercadopago' and provider_payment_id = p_payment_id and order_id = p_order;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  select v_o.event_id, p_actor, 'pago.devuelto', 'orders', p_order::text,
         jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'comprador', v_o.buyer_name)
   where not exists (
     select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action = 'pago.devuelto' and a.detail->>'mp_payment_id' = p_payment_id
   );
  return 'devuelto';
end $function$;

CREATE OR REPLACE FUNCTION public.void_order(p_order uuid, p_refunded boolean DEFAULT false, p_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o orders; v_i order_items; v_new order_status;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede anular compras.' using errcode = '42501'; end if;

  -- Siempre la fecha antes que las tandas, igual que al comprar: dos operaciones a la vez no se traban entre sí.
  perform 1 from events where id = v_o.event_id for no key update;
  if v_o.status = 'pendiente' then
    perform confirm_payment(p_order, null, false);       -- libera la reserva igual que cuando vence
    update orders set status = 'anulada' where id = p_order;
    v_new := 'anulada';
  elsif v_o.status = 'pagada' then
    if exists (select 1 from order_refund_reservations where order_id = p_order and state = 'manual') then
      raise exception 'Esta compra requiere una liquidación ajustada o manual por un consumo de barra.' using errcode = '22023';
    elsif exists (select 1 from order_refund_reservations where order_id = p_order) then
      raise exception 'Esta compra tiene una devolución en curso.' using errcode = '22023';
    end if;
    if exists (select 1 from tickets where order_id = p_order and status = 'usada') then
      raise exception 'Alguien ya entró con esta compra: no se puede anular.' using errcode = '22023';
    end if;
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    v_new := case when p_refunded then 'reembolsada'::order_status else 'anulada'::order_status end;
    perform private.refund_context(p_order, jsonb_build_object('origin', 'anulacion', 'method', 'manual', 'reason', p_note));
    update orders set status = v_new where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
  else
    raise exception 'Esta compra ya está %.', v_o.status using errcode = '22023';
  end if;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'venta.anulada', 'orders', p_order::text,
          jsonb_build_object('estado', v_new, 'antes', v_o.status, 'devuelta', p_refunded, 'nota', nullif(btrim(coalesce(p_note, '')), ''),
                             'total', v_o.total, 'comprador', v_o.buyer_name));
  return v_new::text;
end $function$;

CREATE OR REPLACE FUNCTION public.expire_reservations()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o record; v_e record; n int:=0;
begin
  for v_o in select id from orders where status='pendiente' and reserved_until<now()
    and not(pay_method='transferencia' and transfer_reported_at is not null and transfer_reported_at > now() - interval '48 hours') for update skip locked loop
    perform confirm_payment(v_o.id,null,false); n:=n+1;
  end loop;
  for v_o in select id,event_id from orders where status='pagada' and contract_total>total+balance_paid
    and balance_due_at<now() and not exists(select 1 from tickets k join ticket_types tt on tt.id=k.ticket_type_id
      where k.order_id=orders.id and k.status='usada' and tt.sector<>'extra')
    for update skip locked loop
    perform 1 from events where id = v_o.event_id for no key update;
    -- Lo que ya se entregó o se usó (un vaso, un pasaje) no vuelve al cupo.
    update batches b set sold=greatest(0,b.sold-i.q+i.used)
      from (select x.batch_id, sum(x.quantity)::int as q,
              (select count(*) from tickets k where k.order_id=v_o.id and k.batch_id=x.batch_id and k.status='usada')::int as used
              from order_items x where x.order_id=v_o.id group by x.batch_id) i where b.id=i.batch_id;
    update tickets set status='anulada' where order_id=v_o.id and status='valida';
    update orders set status='expirada' where id=v_o.id;
    perform private.audit(v_o.event_id,'seña.vencida','orders',v_o.id::text,jsonb_build_object('seña_no_reintegrada',true));
    n:=n+1;
  end loop;
  -- Lugares guardados (decisión 024): se sueltan los de una fiesta terminada y los de links que nadie reclamó a tiempo; después
  -- se repasan los premios, que toman lo que se haya liberado antes de que vuelva a la venta.
  -- Fecha por fecha (primero la fecha, después las tandas): un problema en una no frena las demás ni las reservas de arriba.
  for v_e in select e.id, private.event_over(e.id) as over from events e
     where exists (select 1 from private.place_holds h where h.event_id = e.id)
        or (not private.event_over(e.id) and exists (select 1 from promoter_goals g where g.event_id = e.id and g.active and g.reward_ticket_type_id is not null))
     order by e.id loop
    begin
      perform 1 from events where id = v_e.id for no key update;
      delete from private.place_holds h where h.event_id = v_e.id and (v_e.over or exists (select 1 from benefit_links l join benefits b on b.id = l.benefit_id
        where l.id = h.link_id and (l.claimed_by = private.deleted_account_id() or (l.claimed_by is null and b.claim_until < now()))));
      perform private.sync_goal_holds(v_e.id);
    exception when others then raise warning 'lugares guardados %: % %', v_e.id, sqlstate, sqlerrm;
    end;
  end loop;
  update event_roles r set active = false
   where r.active and r.role in ('puerta','barra')
     and exists (select 1 from events e where e.id = r.event_id and e.status = 'finalizado')
     and exists (select 1 from audit_log a where a.event_id = r.event_id and a.action = 'evento.finalizado' and a.at < now() - interval '12 hours');
  update events set status='en_venta',settings=settings-'sale_opens_at'
    where status::text in ('borrador','pausada') and (settings->>'sale_opens_at')::timestamptz<=now();
  return n;
end $function$;

CREATE OR REPLACE FUNCTION private.trg_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_event uuid;
  v_detail jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k, jsonb_build_array(v_old -> k, v_new -> k)), '{}'::jsonb) into v_detail
    from jsonb_object_keys(v_new) k
    where k not in ('updated_at') and (v_old -> k) is distinct from (v_new -> k);
    -- Sin cambios reales, o solo contadores operativos de una tanda: no se registra.
    if v_detail = '{}'::jsonb or (tg_table_name = 'batches' and not exists (
         select 1 from jsonb_object_keys(v_detail) k where k not in ('sold', 'reserved', 'held'))) then
      return new;
    end if;
    v_detail := jsonb_build_object('cambios', v_detail);
  elsif tg_op = 'INSERT' then
    v_detail := jsonb_build_object('nuevo', v_new - 'updated_at');
  else
    v_detail := jsonb_build_object('borrado', v_old - 'updated_at');
  end if;
  v_event := case tg_table_name
               when 'events'  then (v_row ->> 'id')::uuid
               when 'batches' then (select t.event_id from ticket_types t where t.id = (v_row ->> 'ticket_type_id')::uuid)
               else (v_row ->> 'event_id')::uuid end;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_event, auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'dni', v_row ->> 'user_id'), v_detail);
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION private.event_delete_block(p_event uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ev events; n bigint; c record;
begin
  select * into v_ev from events where id = p_event;
  if not found then return 'Esa fecha ya no existe. Recargá la página.'; end if;
  if v_ev.is_sandbox then return 'Es la fiesta de prueba: se maneja desde Entorno de pruebas.'; end if;
  if not exists (select 1 from events where not is_sandbox and id <> p_event and not private.is_retired(id)) then
    return 'Es la única fecha: tiene que quedar al menos una.';
  end if;
  -- Lo que tiene plata o historial, en el orden en que es más probable encontrarlo.
  for c in select * from (values
      (1, 'tickets', 'entrada emitida', 'entradas emitidas'),
      (2, 'orders', 'compra', 'compras'),
      (3, 'payment_attempts', 'intento de pago', 'intentos de pago'),
      (4, 'mp_payments', 'pago de Mercado Pago', 'pagos de Mercado Pago'),
      (5, 'outside_sales', 'cobro por fuera', 'cobros por fuera'),
      (6, 'bar_sales', 'venta de barra', 'ventas de barra'),
      (7, 'bar_shifts', 'caja de barra', 'cajas de barra'),
      (8, 'bar_closings', 'cierre de barra', 'cierres de barra'),
      (9, 'bar_withdrawals', 'retiro de caja', 'retiros de caja'),
      (10, 'bar_void_requests', 'pedido para deshacer una venta', 'pedidos para deshacer ventas'),
      (11, 'bar_stock_counts', 'conteo de inventario', 'conteos de inventario'),
      (12, 'cash_ledger', 'movimiento de caja', 'movimientos de caja'),
      (13, 'wallets', 'saldo de barra', 'saldos de barra'),
      (14, 'promoter_payouts', 'pago a una pública', 'pagos a públicas'),
      (15, 'qr_scans', 'QR escaneado', 'QR escaneados'),
      (16, 'checkins', 'ingreso', 'ingresos'),
      (17, 'regret_requests', 'pedido de arrepentimiento', 'pedidos de arrepentimiento'),
      (18, 'recon_items', 'pago conciliado', 'pagos conciliados'),
      -- Mails recibidos: pueden ser comprobantes de transferencias.
      (19, 'inbound_emails', 'mail recibido', 'mails recibidos')
    ) t(ord, tbl, one, many) order by ord
  loop
    execute format('select count(*) from public.%I where event_id = $1', c.tbl) into n using p_event;
    if n > 0 then
      return format('Tiene %s %s: no se puede borrar. Cerrá la venta u ocultala de la web.', n, case when n = 1 then c.one else c.many end);
    end if;
  end loop;
  select count(*) into n from goal_awards a join promoter_goals g on g.id = a.goal_id where g.event_id = p_event;
  if n > 0 then return format('Tiene %s %s: no se puede borrar.', n, case when n = 1 then 'premio de objetivo entregado' else 'premios de objetivos entregados' end); end if;
  select count(*) into n from benefit_links l
   where l.event_id = p_event and (l.claimed_by is not null or l.claimed_at is not null or l.redeemed_at is not null or l.used_at is not null or l.order_id is not null);
  if n > 0 then return format('Tiene %s %s: no se puede borrar.', n, case when n = 1 then 'regalo ya reclamado' else 'regalos ya reclamados' end); end if;
  if exists (select 1 from promoter_payouts p join benefits b on b.id = p.benefit_id where b.event_id = p_event) then
    return 'Tiene un pago a una pública en consumo: no se puede borrar.';
  end if;
  if exists (select 1 from guest_list where event_id = p_event and checked_in_at is not null) then
    return 'Ya entró gente de la lista: no se puede borrar.';
  end if;
  if exists (select 1 from order_items i join ticket_types t on t.id = i.ticket_type_id where t.event_id = p_event)
     or exists (select 1 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event and (b.sold > 0 or b.reserved > b.held)) then
    return 'Tiene entradas vendidas o reservadas: no se puede borrar. Cerrá la venta u ocultala de la web.';
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.health_problems()
 RETURNS TABLE(key text, event_id uuid, title text, body text, url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
  with fiestas as (
    select e.id, e.status from events e where not e.is_sandbox
  )
  -- 1. Pagadas sin QR (la compra se cobró y no tiene entradas).
  select 'pagadas_sin_qr:' || o.event_id, o.event_id, '⚠️ Compras pagadas sin QR',
         count(*) || ' compra(s) cobradas hace más de 10 minutos no tienen entradas. Revisá Ventas.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pagada' and o.paid_at < now() - interval '10 minutes' and o.paid_at > now() - interval '7 days'
     and not exists (select 1 from tickets t where t.order_id = o.id)
   group by o.event_id
  union all
  -- 2. Reservas vencidas que no se liberaron (la tarea "liberar-reservas" no está corriendo).
  select 'reservas_trabadas:' || o.event_id, o.event_id, '⚠️ Reservas sin liberar',
         count(*) || ' reserva(s) vencidas hace más de 20 minutos siguen reteniendo lugares.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pendiente' and o.reserved_until < now() - interval '20 minutes' and o.reserved_until > now() - interval '3 days'
     and o.transfer_reported_at is null
   group by o.event_id
  union all
  -- 3. Mails trabados (en cola hace más de 30 minutos) o con error en el último día.
  select 'mails:' || m.event_id, m.event_id, '⚠️ Mails sin salir',
         count(*) filter (where m.status in ('pendiente', 'enviando')) || ' en cola hace más de 30 min · ' ||
         count(*) filter (where m.status = 'error') || ' con error. El QR igual está en Mi cuenta.', '/panel/bandeja'
    from mail_outbox m join fiestas f on f.id = m.event_id
   where (m.status in ('pendiente', 'enviando') and m.created_at < now() - interval '30 minutes' and m.created_at > now() - interval '3 days')
      or (m.status = 'error' and m.created_at > now() - interval '1 day')
   group by m.event_id
  union all
  -- 4. Conciliación detenida con la venta abierta (las compras con tarjeta tardan en confirmarse si el webhook falla).
  select 'conciliacion_detenida:' || f.id, f.id, '⚠️ La conciliación no corre',
         'La conciliación con Mercado Pago no está corriendo y la venta está abierta.', '/panel/transacciones'
    from fiestas f
   where f.status = 'en_venta'
     -- Misma lógica que private.recon_tick (F3.4): la noche cada 1 min (alarma a los 5), con movimiento cada 10 min
     -- (alarma a los 30; con el webhook fallando, cada 2 min y alarma a los 20), sin movimiento cada 6 h (alarma a las 7).
     -- Con alguien esperando corre cada 2 min, pero la alarma sigue en 30 (no hace falta más ruido).
     -- Mira el latido, no el historial.
     -- Los cambios de ritmo se miran con 15 min de atraso (empieza la noche, primera compra): si no, la última corrida
     -- del ritmo anterior daría un aviso falso.
     and coalesce((select max(h.last_run_at) from private.recon_heartbeat h), '-infinity') < now() - case
           when private.recon_party_night(interval '2 hours 45 minutes') then interval '5 minutes'
           when exists (select 1 from orders o where o.created_at between now() - interval '3 days' and now() - interval '15 minutes')
             or exists (select 1 from bar_sales s where s.at between now() - interval '3 days' and now() - interval '15 minutes') then
             case when private.webhook_failing() then interval '20 minutes' else interval '30 minutes' end
           else interval '7 hours' end
  union all
  -- 5. Pagos con error de conciliación en el último día.
  select 'conciliacion_errores:' || i.event_id, i.event_id, '⚠️ Pagos para revisar',
         count(*) || ' pago(s) no se pudieron unir solos a su compra. Revisá Transacciones.', '/panel/transacciones'
    from recon_items i join fiestas f on f.id = i.event_id
   where i.status = 'error' and i.checked_at > now() - interval '1 day'
   group by i.event_id
  union all
  -- 6. Copia del respaldo fuera de la base atrasada (02/12, F2.8): se avisa en cada fecha abierta.
  select 'respaldo_atrasado:' || f.id, f.id, '⚠️ Respaldo sin copiar',
         'La copia diaria del respaldo fuera de la base no anda hace más de 26 horas. Revisá la función respaldo-archivo.', '/panel/developer'
    from fiestas f
   where f.status in ('en_venta', 'pausada', 'agotado')
     and coalesce((select s.last_ok_at from private.backup_state s where s.id = 1) < now() - interval '26 hours', true)
  union all
  -- 7. Webhook perdido (05/12, F3.4): la conciliación tuvo que confirmar pagos aprobados que el aviso de Mercado Pago no
  --    trajo en la última hora. El comprador ya tiene su QR; la señal es que el webhook no está andando.
  select 'webhook_perdido:' || r.event_id, r.event_id, '⚠️ El aviso de Mercado Pago no llegó',
         sum(r.recovered) || ' pago(s) se confirmaron por la conciliación y no por el aviso de Mercado Pago. Las entradas ya ' ||
         'salieron; revisá la clave del webhook (MP_WEBHOOK_SECRET).', '/panel/transacciones'
    from recon_runs r join fiestas f on f.id = r.event_id
   where r.recovered > 0 and r.started_at > now() - interval '1 hour'
   group by r.event_id
  union all
  -- 8. Premio ganado sin lugar (decisión 024): se agotó antes de que lo ganara. No puede canjearlo hasta que haya cupo.
  select 'premio_sin_lugar:' || h.event_id, h.event_id, '⚠️ Premios sin lugar',
         count(*) || ' premio(s) de públicas ya ganados no tienen lugar: se agotó la entrada que ganaron. Sumá cupo en Precios y entradas.', '/panel/entradas'
    from private.place_holds h join fiestas f on f.id = h.event_id
   where h.batch_id is null
   group by h.event_id
$function$;

-- Solo cambia cómo se traba la fecha: así no frena a la barra ni a la puerta, que solo la mencionan.
CREATE OR REPLACE FUNCTION private.enforce_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_event uuid; v_sector text; v_cap int; v_sector_cap int; v_used int; v_sector_used int; v_settings jsonb;
begin
  if new.sold + new.reserved <= old.sold + old.reserved then return new; end if;
  select t.event_id, t.sector into v_event, v_sector from ticket_types t where t.id = new.ticket_type_id;
  -- El bus no ocupa lugar en la fiesta: su único tope es el cupo de asientos de la tanda.
  if v_sector = 'extra' then return new; end if;
  select capacity, settings into v_cap, v_settings from events where id = v_event for no key update;
  select coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit), 0),
         coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit) filter (where t.sector = v_sector), 0)
    into v_used, v_sector_used
    from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_event and t.sector <> 'extra';
  if v_used > v_cap then raise exception 'No quedan lugares: se llegó al aforo del evento.' using errcode = '22023'; end if;
  v_sector_cap := nullif(v_settings->'sector_capacity'->>v_sector, '')::int;
  if v_sector_cap is not null and v_sector_used > v_sector_cap then
    raise exception 'No quedan lugares en %.', case v_sector when 'vip' then 'el VIP' else 'la sala' end using errcode = '22023';
  end if;
  return new;
end $function$;

-- El respaldo por fecha incluye los lugares guardados: sin ellos, lo reservado no se sabría de quién es.
do $m$ declare v_def text; v_new text; begin
  v_def := replace(pg_get_functiondef('private.event_snapshot(uuid)'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$    'event_roles',$a$,
    $a$    'place_holds',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from private.place_holds x where x.event_id = p_event),
    'event_roles',$a$);
  if v_new = v_def then raise exception 'event_snapshot: no se encontró dónde agregar place_holds'; end if;
  execute v_new;
end $m$;

-- Los objetivos que ya estaban cumplidos guardan su lugar desde ahora.
do $$ declare v record; begin
  for v in select e.id from public.events e where not private.event_over(e.id) loop perform private.sync_goal_holds(v.id); end loop;
end $$;
