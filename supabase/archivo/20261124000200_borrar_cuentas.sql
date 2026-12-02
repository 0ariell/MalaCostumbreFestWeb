-- APLICADA en Supabase (24/11/2026, desde el SQL Editor por el dueño).
-- =============================================================================
-- PENDIENTE (sin aplicar en Supabase) · Borrar cuentas, quitar del equipo y cancelar invitaciones
-- Decisión del dueño (23/11/2026, AGENTS.md "Borrar como acción del negocio"):
--   * Borrar es real, solo dueños (y la propia persona para su cuenta), por función del servidor y auditado.
--   * Se niega si hay plata a cargo.
--   * "Borrar un usuario" borra su login y sus datos personales; sus compras quedan anónimas.
--   * Nunca se borran orders, order_items, tickets, bar_sales, cash_ledger, promoter_payouts, goal_awards,
--     audit_log ni wallet_txns: se anonimizan o se reapuntan a la cuenta "Cuenta eliminada".
--
-- Qué trae:
--   1. Cuenta "Cuenta eliminada" (id fijo 00000000-0000-0000-0000-00000000dead) con su auth.users, creada acá por SQL.
--   2. Guardas: nunca borrar el último dueño (antes solo cubría el UPDATE); las cajas, los conteos y los escaneos
--      siguen sin poder modificarse, salvo el reapunte a "Cuenta eliminada" mientras se borra una cuenta.
--   3. owner_remove_team_member: "Quitar del equipo" en UNA fecha (borra el rol), solo sin historial en esa fecha.
--      No vuelve por el equipo compartido: queda una marca (private.team_removed) que los disparadores respetan.
--   4. owner_cancel_invitation: "Cancelar invitación" auditada; se quita el DELETE directo sobre la tabla.
--   5. owner_account_deletable: chequeo previo (qué impide borrar una cuenta), para el panel y para Mi cuenta.
--   6. anonymize_and_detach_user: borra los datos personales y reapunta todo a "Cuenta eliminada". Solo service role
--      (la usa la edge function borrar-cuenta, que después borra el login con la Admin API).
--      Solo toca lo que es de la cuenta (compras con buyer_id, sus entradas, sus escaneos y arrepentimientos, su mail de
--      login): nunca usa el nombre ni el DNI del perfil como llave, porque los escribe la propia persona.
--      Se conserva a propósito: blacklist (DNI bloqueados: dato del negocio para la seguridad de la fiesta) y los
--      adjuntos de los mails recibidos (pueden ser comprobantes de transferencias).
-- Volver atrás: las funciones nuevas no las usa nada más; las guardas anteriores están en
--   20261013154445 (keep_one_owner; el trigger de borrado nuevo se apaga con alter table ... disable trigger),
--   20261019165803 (bar_shift_guard), 20261019170740 (bar_stock_guard), 20261019220623 (qr_scans_immutable),
--   20261119151446 + 20261123184020 (share_role / share_promoter). Lo anonimizado no se puede recuperar (es el objetivo).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. La cuenta "Cuenta eliminada"
-- ---------------------------------------------------------------------------
create or replace function private.deleted_account_id() returns uuid
language sql immutable set search_path = public as $$ select '00000000-0000-0000-0000-00000000dead'::uuid $$;
revoke all on function private.deleted_account_id() from public, anon, authenticated;

-- Crea (si falta) el login y el perfil. El login no tiene contraseña ni mail real: nadie puede entrar con él.
-- En Supabase auth.users tiene más columnas (aud, role, instance_id, banned_until): se completan solo si existen.
create or replace function private.ensure_deleted_account() returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid := private.deleted_account_id();
begin
  if not exists (select 1 from auth.users where id = v_id) then
    insert into auth.users (id, email, raw_user_meta_data)
    values (v_id, 'cuenta-eliminada@invalid', jsonb_build_object('name', 'Cuenta eliminada'))
    on conflict (id) do nothing;
    if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'aud') then
      execute 'update auth.users set aud = ''authenticated'', role = ''authenticated'' where id = $1' using v_id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'instance_id') then
      execute 'update auth.users set instance_id = ''00000000-0000-0000-0000-000000000000'' where id = $1 and instance_id is null' using v_id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'banned_until') then
      execute 'update auth.users set banned_until = ''2999-01-01'' where id = $1' using v_id;
    end if;
  end if;
  insert into profiles (id, name, email, dni) values (v_id, 'Cuenta eliminada', 'cuenta-eliminada@invalid', '')
  on conflict (id) do update set name = 'Cuenta eliminada', dni = '', phone = null, birth_date = null, marketing_opt_in = false;
  return v_id;
end $$;
revoke all on function private.ensure_deleted_account() from public, anon, authenticated;
select private.ensure_deleted_account();

-- ¿Este UPDATE solo reapunta datos de la cuenta que se está borrando a "Cuenta eliminada" (o borra el nombre/DNI
-- del titular en un escaneo)? Lo usan las guardas de tablas que no se modifican. La marca la pone solo
-- anonymize_and_detach_user, con el id de la cuenta que se borra.
create or replace function private.account_reassign_only(p_old jsonb, p_new jsonb) returns boolean
language sql stable set search_path = public as $$
  select coalesce(current_setting('mc.borrando_cuenta', true), '') <> ''
     and not exists (
       select 1 from jsonb_each(p_new) n
        where n.key <> 'updated_at' and (p_old -> n.key) is distinct from n.value
          and not (
            ((p_old ->> n.key) = current_setting('mc.borrando_cuenta', true) and (n.value #>> '{}') = private.deleted_account_id()::text)
            or (n.key in ('holder_name', 'holder_dni') and (n.value #>> '{}') in ('Cuenta eliminada', '0'))
          ))
$$;
revoke all on function private.account_reassign_only(jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Guardas
-- ---------------------------------------------------------------------------
-- Cajas: igual que antes, más el reapunte al borrar una cuenta.
create or replace function private.bar_shift_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and private.account_reassign_only(to_jsonb(old), to_jsonb(new)) then return new; end if;
  if tg_op = 'DELETE' then raise exception 'Las cajas no se borran' using errcode = '23514'; end if;
  if new.user_id <> old.user_id or new.event_id <> old.event_id or new.opening_float <> old.opening_float
     or new.opened_at <> old.opened_at or new.open_ref <> old.open_ref or new.station <> old.station then
    raise exception 'El fondo y los datos de apertura de una caja no se modifican' using errcode = '23514';
  end if;
  if old.closed_at is not null and (new.closed_at is distinct from old.closed_at or new.counted_cash is distinct from old.counted_cash
     or new.expected_cash is distinct from old.expected_cash or new.difference is distinct from old.difference
     or new.cash_sales is distinct from old.cash_sales or new.withdrawals is distinct from old.withdrawals
     or new.close_note is distinct from old.close_note or new.closed_by is distinct from old.closed_by) then
    raise exception 'Una caja cerrada no se puede modificar' using errcode = '23514';
  end if;
  return new;
end $$;

create or replace function private.bar_stock_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and private.account_reassign_only(to_jsonb(old), to_jsonb(new)) then return new; end if;
  raise exception 'Los conteos de inventario no se modifican: cargá uno nuevo' using errcode = '23514';
end $$;

create or replace function private.qr_scans_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and private.account_reassign_only(to_jsonb(old), to_jsonb(new)) then return new; end if;
  raise exception 'Los escaneos no se modifican.' using errcode = '42501';
end $$;

-- Al cambiar el mail de un perfil se le aplican invitaciones, entradas sin dueño y compras en efectivo con ese mail
-- (igual que en 20261014011402). Mientras se borra una cuenta no hace nada: si no, volvería a colgarle filas al perfil
-- que se está por borrar y el borrado del login fallaría.
create or replace function private.trg_profile_invitations() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if coalesce(current_setting('mc.borrando_cuenta', true), '') <> '' then return null; end if;
  if new.email is not null then
    perform private.apply_invitations(new.id, new.email);
    update tickets set owner_id = new.id
     where owner_id is null and status <> 'anulada' and lower(holder_email) = lower(new.email);
    update orders set buyer_id = new.id
     where channel = 'efectivo' and lower(buyer_email) = lower(new.email) and buyer_id = created_by and created_by <> new.id;
  end if;
  return null;
end $$;
revoke all on function private.trg_profile_invitations() from public, anon, authenticated;

-- Nunca el último dueño, tampoco borrando (antes solo se cuidaba al desactivar).
-- Si se borra la fecha entera (owner_delete_event), sus roles se van con ella: ahí no aplica.
create or replace function private.trg_keep_one_owner_on_delete() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if old.role = 'owner' and old.active
     and exists (select 1 from events where id = old.event_id)
     and not exists (select 1 from event_roles where event_id = old.event_id and role = 'owner' and active and user_id <> old.user_id) then
    raise exception 'Tiene que quedar al menos un dueño con acceso.' using errcode = '23514';
  end if;
  return old;
end $$;
revoke all on function private.trg_keep_one_owner_on_delete() from public, anon, authenticated;
create or replace trigger event_roles_keep_one_owner_del before delete on public.event_roles
  for each row execute function private.trg_keep_one_owner_on_delete();

-- ---------------------------------------------------------------------------
-- 3. Quitar del equipo (una fecha) sin que el equipo compartido lo vuelva a traer
-- ---------------------------------------------------------------------------
-- Marca "a esta persona la quitaron de esta fecha con este rol". El equipo compartido (share_role/share_promoter)
-- no la vuelve a copiar a esa fecha; si un dueño la vuelve a sumar ahí a mano (invitar/reinvitar), la marca se va.
create table if not exists private.team_removed (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       app_role not null,
  removed_at timestamptz not null default now(),
  removed_by uuid,
  primary key (event_id, user_id, role)
);
revoke all on private.team_removed from public, anon, authenticated;

create or replace function private.trg_team_removed_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_sharing boolean := coalesce(current_setting('mc.compartiendo', true), '') = '1';
begin
  if tg_table_name = 'event_roles' then
    if exists (select 1 from private.team_removed where event_id = new.event_id and user_id = new.user_id and role = new.role) then
      if v_sharing then return null; end if;
      delete from private.team_removed where event_id = new.event_id and user_id = new.user_id and role = new.role;
    end if;
  elsif v_sharing and exists (select 1 from private.team_removed where event_id = new.event_id and user_id = new.user_id and role in ('rrpp', 'organizador'))
        and not exists (select 1 from event_roles where event_id = new.event_id and user_id = new.user_id and role in ('rrpp', 'organizador')) then
    return null;
  end if;
  return new;
end $$;
revoke all on function private.trg_team_removed_guard() from public, anon, authenticated;
create or replace trigger event_roles_team_removed before insert on public.event_roles for each row execute function private.trg_team_removed_guard();
create or replace trigger promoters_team_removed before insert on public.promoters for each row execute function private.trg_team_removed_guard();

-- Igual que en 20261123184020, con la marca "compartiendo" alrededor de la copia.
create or replace function private.share_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('mc.copiando_fecha', true), '') = '1' then return new; end if;
  if pg_trigger_depth() > 1 or new.role in ('cliente', 'invitado') or private.is_sandbox(new.event_id) then return new; end if;
  if new.event_id not in (select private.open_events()) then return new; end if;
  perform set_config('mc.compartiendo', '1', true);
  insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
    select new.user_id, e, new.role, new.parent_id, new.active, new.bar_lead from private.open_events() e where e <> new.event_id
  on conflict (user_id, event_id, role) do update
    set parent_id = excluded.parent_id, active = excluded.active, bar_lead = excluded.bar_lead
    where (event_roles.parent_id, event_roles.active, event_roles.bar_lead) is distinct from (excluded.parent_id, excluded.active, excluded.bar_lead);
  perform set_config('mc.compartiendo', '', true);
  return new;
end $$;
revoke all on function private.share_role() from public, anon, authenticated;

create or replace function private.share_promoter() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('mc.copiando_fecha', true), '') = '1' then return new; end if;
  if pg_trigger_depth() > 1 or private.is_sandbox(new.event_id) then return new; end if;
  if new.event_id not in (select private.open_events()) then return new; end if;
  perform set_config('mc.compartiendo', '1', true);
  -- Si en otra fecha el código o el link ya los usa otra persona, esa fecha queda como estaba.
  insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
    select new.user_id, e, new.code, new.slug, new.guest_quota, new.cash_limit, new.can_sell from private.open_events() e
     where e <> new.event_id
       and not exists (select 1 from promoters x where x.event_id = e and x.user_id <> new.user_id and (x.code = new.code or x.slug = new.slug))
  on conflict (user_id, event_id) do update
    set code = excluded.code, slug = excluded.slug, guest_quota = excluded.guest_quota, cash_limit = excluded.cash_limit, can_sell = excluded.can_sell
    where (promoters.code, promoters.slug, promoters.guest_quota, promoters.cash_limit, promoters.can_sell)
      is distinct from (excluded.code, excluded.slug, excluded.guest_quota, excluded.cash_limit, excluded.can_sell);
  perform set_config('mc.compartiendo', '', true);
  return new;
end $$;
revoke all on function private.share_promoter() from public, anon, authenticated;

-- Qué historial tiene una persona en UNA fecha (si tiene, no se la quita del equipo: se le quita el acceso).
create or replace function private.team_member_history(p_event uuid, p_user uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when exists (select 1 from orders where event_id = p_event and (promoter_id = p_user or (created_by = p_user and buyer_id <> p_user)))
           or exists (select 1 from tickets where event_id = p_event and promoter_id = p_user) then 'ventas' end,
    case when exists (select 1 from sales_links where event_id = p_event and promoter_id = p_user and order_id is not null) then 'links de venta usados' end,
    case when exists (select 1 from checkins where event_id = p_event and scanned_by = p_user)
           or exists (select 1 from qr_scans where event_id = p_event and scanned_by = p_user) then 'escaneos' end,
    case when exists (select 1 from bar_shifts where event_id = p_event and user_id = p_user)
           or exists (select 1 from bar_withdrawals where event_id = p_event and "by" = p_user)
           or exists (select 1 from bar_stock_counts where event_id = p_event and "by" = p_user) then 'cajas de barra' end,
    case when exists (select 1 from bar_sales where event_id = p_event and "by" = p_user)
           or exists (select 1 from bar_void_requests where event_id = p_event and (requested_by = p_user or decided_by = p_user)) then 'cobros en la barra' end,
    case when exists (select 1 from promoter_payouts where event_id = p_event and promoter_id = p_user)
           or exists (select 1 from cash_ledger where event_id = p_event and (promoter_id = p_user or organizer_id = p_user or "by" = p_user or reconciled_by = p_user))
           or exists (select 1 from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event and x."by" = p_user)
           or exists (select 1 from outside_sales where event_id = p_event and recorded_by = p_user) then 'pagos o movimientos de plata' end,
    case when exists (select 1 from goal_awards a join promoter_goals g on g.id = a.goal_id where g.event_id = p_event and a.promoter_id = p_user) then 'premios' end,
    case when exists (select 1 from guest_list where event_id = p_event and promoter_id = p_user) then 'lista de invitados' end
  ], null)
$$;
revoke all on function private.team_member_history(uuid, uuid) from public, anon, authenticated;

create or replace function public.owner_remove_team_member(p_event uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_roles app_role[]; v_hist text[]; r app_role;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede quitar a alguien del equipo.' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'No te podés quitar a vos del equipo.' using errcode = '22023'; end if;
  select array_agg(role order by role) into v_roles from (
    select role from event_roles where event_id = p_event and user_id = p_user and role <> 'cliente' for update) x;
  if v_roles is null then raise exception 'Esa persona no está en el equipo de esta fecha.' using errcode = 'P0002'; end if;
  v_hist := private.team_member_history(p_event, p_user);
  if cardinality(v_hist) > 0 then
    raise exception 'No se puede quitar del equipo: en esta fecha tiene %. Para que no entre más, usá "Quitar acceso".',
      array_to_string(v_hist, ', ') using errcode = '23514';
  end if;

  -- Que nada de esto se copie a las otras fechas (el equipo compartido).
  perform set_config('mc.copiando_fecha', '1', true);
  update event_roles set parent_id = null where event_id = p_event and parent_id = p_user;
  delete from guest_access where event_id = p_event and user_id = p_user;
  delete from promoters where event_id = p_event and user_id = p_user;
  foreach r in array v_roles loop
    insert into private.team_removed (event_id, user_id, role, removed_by) values (p_event, p_user, r, auth.uid())
    on conflict (event_id, user_id, role) do update set removed_at = now(), removed_by = excluded.removed_by;
  end loop;
  delete from event_roles where event_id = p_event and user_id = p_user and role <> 'cliente';
  perform set_config('mc.copiando_fecha', '', true);

  perform private.audit(p_event, 'equipo.quitado', 'event_roles', p_user::text, jsonb_build_object('roles', to_jsonb(v_roles)));
  return jsonb_build_object('roles', to_jsonb(v_roles));
end $$;
revoke all on function public.owner_remove_team_member(uuid, uuid) from public, anon;
grant execute on function public.owner_remove_team_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Cancelar invitación (auditada; ya no hay DELETE directo)
-- ---------------------------------------------------------------------------
create or replace function public.owner_cancel_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v event_invitations;
begin
  select * into v from event_invitations where id = p_invitation for update;
  if not found then raise exception 'Esa invitación ya no existe.' using errcode = 'P0002'; end if;
  if auth.uid() is null or not private.is_owner(v.event_id) then
    raise exception 'Solo un dueño puede cancelar invitaciones.' using errcode = '42501';
  end if;
  if v.accepted_at is not null then
    raise exception 'Esa persona ya entró con la invitación: para sacarla, usá "Quitar acceso" o "Quitar del equipo".' using errcode = '22023';
  end if;
  delete from event_invitations where id = p_invitation;
  perform private.audit(v.event_id, 'invitacion.cancelada', 'event_invitations', v.id::text, jsonb_build_object('rol', v.role));
end $$;
revoke all on function public.owner_cancel_invitation(uuid) from public, anon;
grant execute on function public.owner_cancel_invitation(uuid) to authenticated;
revoke delete on public.event_invitations from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Qué impide borrar una cuenta
-- ---------------------------------------------------------------------------
-- "Viva" = una fecha que no está Terminada (y, si es de prueba, que no se cerró). Definiciones de "pendiente":
--   dueño       : rol de dueño activo en cualquier fecha (primero se le saca el rol).
--   caja        : una caja de barra abierta a su nombre (bar_shifts sin closed_at).
--   saldo       : saldo de barra > 0 en una entrada suya (owner_id) de una fecha viva.
--   sena        : compra pagada con seña y saldo sin cobrar (contract_total > total + balance_paid).
--   compra      : compra esperando el pago (status 'pendiente').
--   entradas    : entradas válidas (suyas o a su nombre) para una fecha viva que no pasó (empieza hace menos de 18 h o después).
--   comision    : vendió o ganó premios como pública en una fecha viva (la liquidación no se cerró), o en cualquier fecha
--                 la comisión de mesas/vouchers + premios por objetivos alcanzados (se suman todos, de más) supera lo pagado.
--   efectivo    : movimientos de efectivo sin conciliar a su nombre (cash_ledger: promoter_id, organizer_id o by).
--   arrepent.   : un pedido de arrepentimiento sin resolver con su mail.
--   premio      : ya hay otra cuenta borrada con el mismo premio (goal_awards no admite dos iguales).
-- Qué es "de la cuenta". Nunca se usa el nombre ni el DNI del perfil como llave: los escribe la propia persona
-- (grant update (name, dni) on profiles) y podría poner los de otro para borrarle sus datos.
--   mail de login : el de auth.users (la persona no lo puede cambiar desde la base).
--   compras       : buyer_id = la cuenta, o con su mail de login como comprador (ej. una venta en efectivo que cargó una
--                   pública a su nombre).
--   entradas      : owner_id = la cuenta; de sus compras y sin dueño (owner_id null); o a nombre de su mail de login.
create or replace function private.account_login_email(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select lower(btrim(coalesce((select email from auth.users where id = p_user), (select email from profiles where id = p_user), '')))
$$;
revoke all on function private.account_login_email(uuid) from public, anon, authenticated;

create or replace function private.account_orders(p_user uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select o.id from orders o
   where o.buyer_id = p_user
      or (nullif(private.account_login_email(p_user), '') is not null and lower(o.buyer_email) = private.account_login_email(p_user))
$$;
revoke all on function private.account_orders(uuid) from public, anon, authenticated;

create or replace function private.account_tickets(p_user uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select t.id from tickets t
   where t.owner_id = p_user
      or (t.owner_id is null and t.order_id in (select private.account_orders(p_user)))
      or (nullif(private.account_login_email(p_user), '') is not null and lower(t.holder_email) = private.account_login_email(p_user))
$$;
revoke all on function private.account_tickets(uuid) from public, anon, authenticated;

create or replace function private.account_delete_blockers(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_p profiles; v jsonb := '[]'::jsonb;
begin
  select * into v_p from profiles where id = p_user;
  if not found then return jsonb_build_array(jsonb_build_object('code', 'no_existe', 'text', 'Esa cuenta ya no existe.')); end if;
  if p_user = private.deleted_account_id() then
    return jsonb_build_array(jsonb_build_object('code', 'cuenta_eliminada', 'text', 'Es la cuenta que guarda lo borrado.'));
  end if;
  if exists (select 1 from event_roles where user_id = p_user and role = 'owner' and active) then
    v := v || jsonb_build_object('code', 'dueno', 'text', 'Es dueño de una fecha: primero hay que sacarle ese rol.');
  end if;
  if exists (select 1 from bar_shifts where user_id = p_user and closed_at is null) then
    v := v || jsonb_build_object('code', 'caja', 'text', 'Tiene una caja de barra abierta.');
  end if;
  if exists (select 1 from tickets t join wallets w on w.id = t.wallet_id join events e on e.id = t.event_id
              where t.owner_id = p_user and w.balance > 0 and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null)) then
    v := v || jsonb_build_object('code', 'saldo', 'text', 'Tiene saldo para la barra sin usar.');
  end if;
  if exists (select 1 from orders where buyer_id = p_user and status = 'pagada' and contract_total is not null and contract_total > total + balance_paid) then
    v := v || jsonb_build_object('code', 'sena', 'text', 'Tiene una seña con saldo por pagar.');
  end if;
  if exists (select 1 from orders where buyer_id = p_user and status = 'pendiente') then
    v := v || jsonb_build_object('code', 'compra', 'text', 'Tiene una compra esperando el pago.');
  end if;
  if exists (select 1 from tickets t join events e on e.id = t.event_id
              where t.status = 'valida' and t.id in (select private.account_tickets(p_user))
                and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null) and e.starts_at > now() - interval '18 hours') then
    v := v || jsonb_build_object('code', 'entradas', 'text', 'Tiene entradas para una fecha que todavía no pasó.');
  end if;
  if exists (select 1 from orders o join events e on e.id = o.event_id
              where o.promoter_id = p_user and o.status = 'pagada' and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null))
     or exists (select 1 from goal_awards a join promoter_goals g on g.id = a.goal_id join events e on e.id = g.event_id
                 where a.promoter_id = p_user and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null))
     or exists (
       select 1 from events e
        where exists (select 1 from orders o where o.event_id = e.id and o.promoter_id = p_user)
          and coalesce((select sum(round(i.quantity * i.unit_price * tt.commission_pct / 100.0))
                          from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
                         where o.event_id = e.id and o.promoter_id = p_user and o.status = 'pagada' and tt.commission_pct is not null), 0)
            + coalesce((select sum(g.reward) from promoter_goals g
                         where g.event_id = e.id and (g.promoter_id is null or g.promoter_id = p_user)
                           and g.min_count <= (select count(*) from tickets t join orders o on o.id = t.order_id
                                                 where t.event_id = e.id and t.promoter_id = p_user and o.status = 'pagada' and t.status <> 'anulada')), 0)
            > coalesce((select sum(amount) from promoter_payouts where event_id = e.id and promoter_id = p_user), 0)) then
    v := v || jsonb_build_object('code', 'comision', 'text', 'Tiene comisiones o premios de pública sin liquidar.');
  end if;
  if exists (select 1 from cash_ledger where not reconciled and (promoter_id = p_user or organizer_id = p_user or "by" = p_user)) then
    v := v || jsonb_build_object('code', 'efectivo', 'text', 'Tiene efectivo a cargo sin rendir.');
  end if;
  if exists (select 1 from regret_requests where status = 'pendiente' and order_id in (select id from orders where buyer_id = p_user)) then
    v := v || jsonb_build_object('code', 'arrepentimiento', 'text', 'Tiene un pedido de arrepentimiento sin resolver.');
  end if;
  if exists (select 1 from goal_awards a where a.promoter_id = p_user
               and exists (select 1 from goal_awards b where b.goal_id = a.goal_id and b.promoter_id = private.deleted_account_id())) then
    v := v || jsonb_build_object('code', 'premio', 'text', 'Ya hay otra cuenta borrada con el mismo premio: avisá a quien mantiene el sistema.');
  end if;
  return v;
end $$;
revoke all on function private.account_delete_blockers(uuid) from public, anon, authenticated;

-- ¿Quién puede borrar cuentas ajenas? Un dueño activo de una fecha real (nunca un "dueño" de la fiesta de prueba).
create or replace function private.is_real_owner(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from event_roles r join events e on e.id = r.event_id
                  where r.user_id = p_user and r.role = 'owner' and r.active and not e.is_sandbox)
$$;
revoke all on function private.is_real_owner(uuid) from public, anon, authenticated;

-- Chequeo previo para el panel (dueños) y para Mi cuenta (la propia persona).
create or replace function public.owner_account_deletable(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'Tu sesión venció. Volvé a ingresar.' using errcode = '42501'; end if;
  if p_user is distinct from auth.uid() and not private.is_real_owner(auth.uid()) then
    raise exception 'Solo un dueño puede borrar cuentas.' using errcode = '42501';
  end if;
  v := private.account_delete_blockers(p_user);
  return jsonb_build_object('deletable', jsonb_array_length(v) = 0, 'reasons', v);
end $$;
revoke all on function public.owner_account_deletable(uuid) from public, anon;
grant execute on function public.owner_account_deletable(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Borrar los datos personales y reapuntar todo a "Cuenta eliminada"
-- ---------------------------------------------------------------------------
-- Cambia en un JSON los valores de texto exactos (un mail, un nombre, un DNI) por otro. No toca números ni partes.
create or replace function private.scrub_json(p jsonb, p_needles text[], p_repl text) returns jsonb
language plpgsql immutable set search_path = public as $$
declare v text := p::text; n text;
begin
  if p is null then return null; end if;
  foreach n in array p_needles loop
    if n is not null and length(n) >= 3 then v := replace(v, to_json(n)::text, to_json(p_repl)::text); end if;
  end loop;
  return v::jsonb;
end $$;
revoke all on function private.scrub_json(jsonb, text[], text) from public, anon, authenticated;

create or replace function private.anonymize_and_detach_user(p_user uuid, p_actor uuid default null, p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_p profiles; v_ph uuid; v_block jsonb; v_mail text; v_new_mail text; v_tag text;
  v_tickets uuid[]; v_order_ids uuid[]; v_values text[]; v_orders int := 0; v_tix int := 0; r record;
begin
  if p_user is null then raise exception 'Falta la cuenta a borrar.' using errcode = '22023'; end if;
  if p_user = private.deleted_account_id() then raise exception 'Esa es la cuenta que guarda lo borrado: no se borra.' using errcode = '22023'; end if;
  select * into v_p from profiles where id = p_user for update;
  if not found then raise exception 'Esa cuenta ya no existe.' using errcode = 'P0002'; end if;
  v_ph := private.ensure_deleted_account();
  -- Que ninguna caja se abra mientras tanto (bar_sales/bar_shifts nuevas se cuelgan de este perfil).
  perform 1 from bar_shifts where user_id = p_user for update;

  v_block := private.account_delete_blockers(p_user);
  if jsonb_array_length(v_block) > 0 then
    raise exception 'No se puede borrar la cuenta: %', (select string_agg(x ->> 'text', ' ') from jsonb_array_elements(v_block) x)
      using errcode = '23514';
  end if;

  v_mail := nullif(private.account_login_email(p_user), '');
  v_tag := left(replace(p_user::text, '-', ''), 12);
  v_new_mail := 'eliminado+' || v_tag || '@invalid';   -- sin punto: los mails nunca se encolan a esta dirección
  perform set_config('mc.borrando_cuenta', p_user::text, true);
  perform set_config('mc.copiando_fecha', '1', true);  -- nada de esto se copia a otras fechas

  -- a) Datos personales, solo de lo que es de la cuenta (ver account_tickets). Antes de reapuntar, para encontrarlo.
  select coalesce(array_agg(x), '{}') into v_order_ids from private.account_orders(p_user) x;
  select coalesce(array_agg(x), '{}') into v_tickets from private.account_tickets(p_user) x;
  -- Lo exacto que figuraba en sus compras y entradas (para limpiar su historial; solo textos de 5 o más letras).
  select coalesce(array_agg(distinct v) filter (where length(v) >= 5), '{}') into v_values from (
    select btrim(buyer_name) v from orders where id = any(v_order_ids) union all select btrim(buyer_dni) from orders where id = any(v_order_ids)
    union all select lower(btrim(buyer_email)) from orders where id = any(v_order_ids)
    union all select btrim(holder_name) from tickets where id = any(v_tickets) union all select btrim(holder_dni) from tickets where id = any(v_tickets)
    union all select lower(btrim(holder_email)) from tickets where id = any(v_tickets) and holder_email is not null) x
   where v is not null and v not in ('Cuenta eliminada');
  v_values := array_append(v_values, v_mail);

  update orders set buyer_name = 'Cuenta eliminada', buyer_dni = '0', buyer_email = v_new_mail where id = any(v_order_ids);
  get diagnostics v_orders = row_count;
  update tickets set holder_name = 'Cuenta eliminada', holder_dni = '0', holder_email = v_new_mail where id = any(v_tickets);
  get diagnostics v_tix = row_count;
  update qr_scans set holder_name = 'Cuenta eliminada', holder_dni = '0'
   where ticket_id = any(v_tickets) and (holder_name is distinct from 'Cuenta eliminada' or holder_dni is distinct from '0');
  -- Arrepentimientos de sus compras (el mail de un arrepentimiento lo escribe cualquiera: no sirve de llave).
  update regret_requests set name = 'Cuenta eliminada', dni = '0', email = v_new_mail where order_id = any(v_order_ids);
  update mail_outbox set to_email = v_new_mail,
         status = case when status in ('pendiente', 'error') then 'omitido' else status end,
         last_error = case when status in ('pendiente', 'error') then 'Cuenta eliminada' else last_error end
   where (v_mail is not null and lower(to_email) = v_mail) or order_id = any(v_order_ids);
  update event_invitations set email = v_new_mail, name = '', revoked_at = case when accepted_at is null then coalesce(revoked_at, now()) else revoked_at end
   where v_mail is not null and lower(email) = v_mail;
  update event_reminders set recipient_email = v_new_mail,
         cancelled_at = case when completed_at is null then coalesce(cancelled_at, now()) else cancelled_at end
   where v_mail is not null and lower(recipient_email) = v_mail;
  -- Pagos de Mercado Pago de sus compras (o pagados con su mail de login): sin pagador. En el detalle (el pago crudo
  -- de MP de las transferencias) se sacan las claves con datos de quien pagó.
  update mp_payments set payer_name = 'Cuenta eliminada', payer_email = v_new_mail,
         detail = case when detail is null then null
                       else (detail - 'payer' - 'card' - 'additional_info') #- '{point_of_interaction,transaction_data,bank_info,payer}' end
   where id in (select mp_payment_id from orders where id = any(v_order_ids) and mp_payment_id is not null)
      or external_reference in (select id::text from orders where id = any(v_order_ids)
                                union select short_code from orders where id = any(v_order_ids) and short_code is not null)
      or (v_mail is not null and lower(payer_email) = v_mail);
  -- Mails que mandó a la casilla de la fiesta: sin remitente ni texto (los adjuntos quedan: pueden ser comprobantes).
  if v_mail is not null then
    update inbound_emails set sender = v_new_mail, text_body = '', html_body = null, subject = '(cuenta eliminada)'
     where position(v_mail in lower(sender)) > 0;
  end if;
  update sandbox_accounts set email = v_new_mail, name = 'Cuenta eliminada', password = '' where user_id = p_user;
  update page_events set user_id = null where user_id = p_user;
  -- Historial: solo las filas de la cuenta (lo que hizo o lo que es sobre ella o sus compras), y solo su mail y los
  -- valores exactos de sus compras y entradas. Nunca el nombre del perfil.
  update audit_log set detail = private.scrub_json(detail, v_values, 'Cuenta eliminada')
   where actor_id = p_user or entity_id = p_user::text or entity_id = any(array(select x::text from unnest(v_order_ids) x))
      or entity_id = any(array(select x::text from unnest(v_tickets) x));

  -- d) El perfil queda sin datos (antes de reapuntar: con la marca puesta, cambiar el mail no dispara nada; el login
  --    lo borra la edge function y el perfil se va por cascade)
  update profiles set name = 'Cuenta eliminada', email = v_new_mail, dni = '', phone = null, birth_date = null, marketing_opt_in = false
   where id = p_user;

  -- b) Lo que es configuración de la persona (no historia): se saca
  delete from guest_access where user_id = p_user;
  update event_roles set parent_id = null where parent_id = p_user;
  update event_invitations set parent_id = null where parent_id = p_user;

  -- c) Toda referencia que frena el borrado del perfil pasa a "Cuenta eliminada" (las FKs con cascade se van solas:
  --    sus roles, sus códigos de pública y sus avisos al celular).
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass and c.confdeltype <> 'c' and cardinality(c.conkey) = 1
  loop
    execute format('update %s set %I = $1 where %I = $2', r.tbl, r.col, r.col) using v_ph, p_user;
  end loop;
  -- …y las que guardan quién hizo algo sin FK (quedarían apuntando a nadie)
  for r in
    select c.table_name as tbl, c.column_name as col from information_schema.columns c
      join (values ('audit_log','actor_id'), ('bar_sales','void_requested_by'), ('bar_sales','voided_by'), ('bar_shifts','closed_by'),
                   ('bar_shifts','reviewed_by'), ('benefits','created_by'), ('guest_access','updated_by'), ('mp_payments','ignored_by'),
                   ('qr_scans','scanned_by'), ('recon_items','decided_by'), ('regret_requests','resolved_by'), ('sandbox_accounts','created_by'),
                   ('web_content','draft_by'), ('web_content','published_by'), ('web_versions','published_by'), ('bar_product_costs','updated_by'))
           l(t, k) on l.t = c.table_name and l.k = c.column_name
     where c.table_schema = 'public'
  loop
    execute format('update public.%I set %I = $1 where %I = $2', r.tbl, r.col, r.col) using v_ph, p_user;
  end loop;

  perform set_config('mc.borrando_cuenta', '', true);
  perform set_config('mc.copiando_fecha', '', true);

  -- e) Registro sin datos personales
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values ((select id from events where id = p_event), p_actor, 'cuenta.borrada', 'profiles', p_user::text,
          jsonb_build_object('quien', case when p_actor = p_user then 'la persona' else 'un dueño' end, 'compras', v_orders, 'entradas', v_tix));
  return jsonb_build_object('ok', true, 'compras', v_orders, 'entradas', v_tix);
end $$;
revoke all on function private.anonymize_and_detach_user(uuid, uuid, uuid) from public, anon, authenticated;

-- La puerta para la edge function borrar-cuenta (solo service role). Vuelve a chequear quién pide.
create or replace function public.anonymize_and_detach_user(p_user uuid, p_actor uuid default null, p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_actor is distinct from p_user and (p_actor is null or not private.is_real_owner(p_actor)) then
    raise exception 'Solo un dueño puede borrar cuentas ajenas.' using errcode = '42501';
  end if;
  return private.anonymize_and_detach_user(p_user, p_actor, p_event);
end $$;
revoke all on function public.anonymize_and_detach_user(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.anonymize_and_detach_user(uuid, uuid, uuid) to service_role;
