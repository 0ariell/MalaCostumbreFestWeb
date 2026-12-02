-- =============================================================================
-- APLICADA en Supabase el 13/10/2026 (versión 20261013154445) · El dueño arma el equipo desde el panel
--
-- Invitar = dejar anotado "este mail tiene este rol". Si la persona ya tiene
-- cuenta, el acceso se activa en el momento; si no, se activa solo cuando se
-- registra con ese mail (no hace falta mandar mails: el plan gratis tiene pocos).
-- A públicas y organizadores se les crea su código y link de venta.
-- El dueño también puede: quitar o devolver accesos, cambiar a qué organizador
-- responde una pública y ajustar su cupo de invitados y tope de efectivo.
-- Siempre tiene que quedar al menos un dueño activo.
-- =============================================================================

create table if not exists public.event_invitations (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references events(id) on delete cascade,
  email         text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  name          text not null default '',
  role          app_role not null check (role <> 'cliente'),
  parent_id     uuid references profiles(id),
  created_by    uuid references profiles(id) default auth.uid(),
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  accepted_user uuid references profiles(id),
  updated_at    timestamptz not null default now(),
  unique (event_id, email, role)
);
create index if not exists event_invitations_email_idx on public.event_invitations (email) where accepted_at is null;
create index if not exists event_invitations_parent_idx on public.event_invitations (parent_id);
create index if not exists event_invitations_created_by_idx on public.event_invitations (created_by);
create index if not exists event_invitations_accepted_user_idx on public.event_invitations (accepted_user);
alter table public.event_invitations enable row level security;
create policy "owner ve invitaciones"    on public.event_invitations for select to authenticated using ((select private.is_owner(event_id)));
create policy "owner invita"             on public.event_invitations for insert to authenticated with check ((select private.is_owner(event_id)) and created_by = (select auth.uid()));
create policy "owner cancela pendientes" on public.event_invitations for delete to authenticated using ((select private.is_owner(event_id)) and accepted_at is null);
grant select, insert, delete on public.event_invitations to authenticated;
create trigger event_invitations_touch before update on public.event_invitations for each row execute function private.trg_touch();
create trigger audit_invitations after insert or delete on public.event_invitations for each row execute function private.trg_audit();

-- Código de venta único a partir del nombre: "Juana Pérez" → JUANA, JUANA2…
create or replace function private.unique_promoter_code(p_event uuid, p_name text) returns text
language plpgsql stable set search_path = public, extensions as $$
declare
  v_base text := upper(regexp_replace(translate(split_part(btrim(p_name), ' ', 1), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'), '[^A-Za-z0-9]', '', 'g'));
  v_code text; i int := 1;
begin
  if length(v_base) < 3 then v_base := 'PUBLICA'; end if;
  v_base := left(v_base, 12);
  v_code := v_base;
  while exists (select 1 from promoters where event_id = p_event and (upper(code) = v_code or lower(slug) = lower(v_code))) loop
    i := i + 1; v_code := v_base || i;
  end loop;
  return v_code;
end $$;
revoke execute on function private.unique_promoter_code(uuid, text) from public, anon, authenticated;

-- Aplica las invitaciones pendientes de un mail a una cuenta
create or replace function private.apply_invitations(p_user uuid, p_email text, p_event uuid default null) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare inv record; v_name text; v_code text; n int := 0;
begin
  select name into v_name from profiles where id = p_user;
  for inv in select * from event_invitations
             where email = lower(btrim(p_email)) and accepted_at is null and (p_event is null or event_id = p_event)
             for update loop
    insert into event_roles (user_id, event_id, role, parent_id, active)
    values (p_user, inv.event_id, inv.role, inv.parent_id, true)
    on conflict (user_id, event_id, role) do update set active = true, parent_id = coalesce(excluded.parent_id, event_roles.parent_id);
    if inv.role in ('rrpp', 'organizador') and not exists (select 1 from promoters where user_id = p_user and event_id = inv.event_id) then
      v_code := private.unique_promoter_code(inv.event_id, coalesce(nullif(v_name, ''), nullif(inv.name, ''), split_part(p_email, '@', 1)));
      insert into promoters (user_id, event_id, code, slug) values (p_user, inv.event_id, v_code, lower(v_code));
    end if;
    update event_invitations set accepted_at = now(), accepted_user = p_user where id = inv.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function private.apply_invitations(uuid, text, uuid) from public, anon, authenticated;

-- Al invitar a alguien que ya tiene cuenta: acceso inmediato
create or replace function private.trg_invitation_apply() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_user uuid;
begin
  select id into v_user from profiles where lower(email) = new.email limit 1;
  if v_user is not null then perform private.apply_invitations(v_user, new.email, new.event_id); end if;
  return null;
end $$;
revoke execute on function private.trg_invitation_apply() from public, anon, authenticated;
create trigger event_invitations_apply after insert on public.event_invitations for each row execute function private.trg_invitation_apply();

-- Al registrarse (o cambiar de mail): se aplican las invitaciones que tenga
create or replace function private.trg_profile_invitations() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.email is not null then perform private.apply_invitations(new.id, new.email); end if;
  return null;
end $$;
revoke execute on function private.trg_profile_invitations() from public, anon, authenticated;
create trigger profiles_apply_invitations after insert or update of email on public.profiles for each row execute function private.trg_profile_invitations();

-- Accesos: el dueño activa/desactiva y cambia el organizador de una pública
create policy "owner gestiona accesos" on public.event_roles for update to authenticated
  using ((select private.is_owner(event_id))) with check ((select private.is_owner(event_id)));
grant update (active, parent_id) on public.event_roles to authenticated;

create or replace function private.trg_keep_one_owner() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if old.role = 'owner' and old.active and not new.active
     and not exists (select 1 from event_roles where event_id = old.event_id and role = 'owner' and active and user_id <> old.user_id) then
    raise exception 'Tiene que quedar al menos un dueño con acceso.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function private.trg_keep_one_owner() from public, anon, authenticated;
create trigger event_roles_keep_one_owner before update on public.event_roles for each row execute function private.trg_keep_one_owner();

-- Públicas: el dueño ajusta cupo de invitados, tope de efectivo y código
create policy "owner ajusta publicas" on public.promoters for update to authenticated
  using ((select private.is_owner(event_id))) with check ((select private.is_owner(event_id)));
grant update (guest_quota, cash_limit, code, slug) on public.promoters to authenticated;
create trigger audit_promoters after update on public.promoters for each row execute function private.trg_audit();

-- Sincronización: las invitaciones también tienen marcador
create or replace function public.sync_markers(p_event uuid) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select case when exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role <> 'cliente')
  then jsonb_build_object(
    'events',            (select concat(max(updated_at), '|', count(*)) from events where id = p_event),
    'ticket_types',      (select concat(max(updated_at), '|', count(*)) from ticket_types where event_id = p_event),
    'batches',           (select concat(max(b.updated_at), '|', count(*)) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'promoters',         (select concat(max(updated_at), '|', count(*)) from promoters where event_id = p_event),
    'orders',            (select concat(max(updated_at), '|', count(*)) from orders where event_id = p_event),
    'tickets',           (select concat(max(updated_at), '|', count(*)) from tickets where event_id = p_event),
    'wallets',           (select concat(max(updated_at), '|', count(*)) from wallets where event_id = p_event),
    'wallet_txns',       (select concat(max(x.updated_at), '|', count(*)) from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',        (select concat(max(updated_at), '|', count(*)) from guest_list where event_id = p_event),
    'checkins',          (select concat(max(updated_at), '|', count(*)) from checkins where event_id = p_event),
    'cash_ledger',       (select concat(max(updated_at), '|', count(*)) from cash_ledger where event_id = p_event),
    'bar_products',      (select concat(max(updated_at), '|', count(*)) from bar_products where event_id = p_event),
    'bar_sales',         (select concat(max(updated_at), '|', count(*)) from bar_sales where event_id = p_event),
    'commission_rules',  (select concat(max(updated_at), '|', count(*)) from commission_rules where event_id = p_event),
    'coupons',           (select concat(max(updated_at), '|', count(*)) from coupons where event_id = p_event),
    'event_roles',       (select concat(max(updated_at), '|', count(*)) from event_roles where event_id = p_event),
    'event_invitations', (select concat(max(updated_at), '|', count(*)) from event_invitations where event_id = p_event),
    'blacklist',         (select concat(max(updated_at), '|', count(*)) from blacklist where event_id = p_event),
    'profiles',          (select concat(max(updated_at), '|', count(*)) from profiles),
    'audit_log',         (select concat(max(id), '|', count(*)) from audit_log where event_id = p_event))
  end;
$$;
