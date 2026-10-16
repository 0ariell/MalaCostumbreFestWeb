-- =============================================================================
-- Promotoras: autorización de venta individual (can_sell)
--
-- Agrega la columna can_sell a promoters: true = puede vender, false = no.
-- Las existentes conservan true para no cortar ventas activas.
-- Las nuevas empiezan en false hasta que un owner las habilite.
--
-- RPC owner_set_promoter_sales: solo dueño del evento, solo promoter propia del evento,
-- nunca self-modificación, con auditoría.
-- =============================================================================

alter table promoters add column if not exists can_sell boolean not null default true;

-- RPC: owner habilita/deshabilita la venta de una pública.
create or replace function public.owner_set_promoter_sales(p_event uuid, p_promoter uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_actor uuid := auth.uid();
  v_is_owner boolean;
  v_is_promoter boolean;
  v_old boolean;
begin
  -- 1. Debe estar autenticado
  if v_actor is null then
    raise exception 'Tenés que iniciar sesión para hacer esto.' using errcode = '28000';
  end if;

  -- 2. Debe ser owner del evento
  select private.is_owner(p_event) into v_is_owner;
  if not v_is_owner then
    raise exception 'Solo un dueño puede cambiar el permiso de venta de una pública.' using errcode = '42501';
  end if;

  -- 3. La pública debe pertenecer a ese evento y tener rol rrpp u organizador activo
  select exists (
    select 1 from promoters p
    join event_roles r on r.event_id = p.event_id and r.user_id = p.user_id and r.active
    where p.user_id = p_promoter and p.event_id = p_event and r.role in ('rrpp', 'organizador')
  ) into v_is_promoter;

  if not v_is_promoter then
    raise exception 'La pública no existe o no pertenece a este evento.' using errcode = '22023';
  end if;

  -- 4. No se permite que una pública modifique su propio can_sell
  if v_actor = p_promoter then
    raise exception 'No podés cambiar tu propio permiso de venta.' using errcode = '42501';
  end if;

  -- 5. Lee el valor actual (sin cambios si es igual)
  select can_sell into v_old from promoters where user_id = p_promoter and event_id = p_event;
  if v_old is distinct from p_enabled then
    update promoters set can_sell = p_enabled where user_id = p_promoter and event_id = p_event;

    -- 6. Auditoría
    perform private.audit(p_event, 'promoter.can_sell', 'promoter', p_promoter::text,
      jsonb_build_object('antes', v_old, 'despues', p_enabled));
  end if;
end $$;
revoke all on function public.owner_set_promoter_sales(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.owner_set_promoter_sales(uuid, uuid, boolean) to authenticated;

-- apply_invitations: nuevas públicas empiezan con can_sell = false.
-- El owner las habilita expresamente desde el panel.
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
      insert into promoters (user_id, event_id, code, slug, can_sell) values (p_user, inv.event_id, v_code, lower(v_code), false);
    end if;
    update event_invitations set accepted_at = now(), accepted_user = p_user where id = inv.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function private.apply_invitations(uuid, text, uuid) from public, anon, authenticated;
