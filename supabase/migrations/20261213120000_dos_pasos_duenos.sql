-- F9.1 · 2FA (segundo paso con código del celular) para los dueños. Decisión D9 del plan: sí.
--
-- Regla: una sesión tiene poderes de dueño solo si pasó el segundo paso (aal2 en el token), salvo una cuenta que todavía
-- no lo activó mientras "estricto" esté apagado (período para que los dueños lo activen sin quedar afuera).
-- Cuando la cuenta lo activa, a esa cuenta se le exige desde ese momento. Con "estricto" prendido, a todas.
-- Las funciones del servidor que actúan por un dueño (devolver-pago, conciliar-mp, conciliar-auto, borrar-cuenta,
-- entorno-prueba) llaman con la clave de servicio: el control lo hacen ellas con public.owner_mfa_ok_for.
--
-- Volver atrás:
--   1) update private.mfa_policy set strict = false;    (si alguien quedó afuera con "estricto" prendido)
--   2) para sacar todo, en este orden: primero volver a publicar las 5 funciones del servidor de arriba en su versión
--      anterior (sin _shared/mfa.ts; si no, quedan llamando a owner_mfa_ok_for y frenan a todos), después volver a crear has_role, is_any_owner, my_owned_events, is_real_owner, owner_health y
--      refunds_pending como estaban en 00000000000000_baseline.sql (owner_health y refunds_pending: la versión vigente
--      antes de esta migración, que se copia abajo sin la línea "private.owner_mfa_ok"), volver a crear la política
--      "mi perfil" de profiles sin "and private.owner_mfa_ok()" y recién al final borrar private.owner_mfa_ok,
--      public.owner_mfa_ok_for y private.mfa_policy.
-- Se cuentan solo los factores TOTP verificados, igual que la web (si algún día se suma otro tipo, revisar los dos lados).

create table if not exists private.mfa_policy (
  id boolean primary key default true check (id),
  strict boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table private.mfa_policy enable row level security;
insert into private.mfa_policy (id, strict) values (true, false) on conflict (id) do nothing;
revoke all on private.mfa_policy from public, anon, authenticated;

-- ¿Esta persona puede usar sus poderes de dueño en esta sesión?
-- p_user = quien llama (auth.uid()): mira el aal del token. Sin sesión de usuario y sin ser anónimo (clave de servicio o
-- tareas internas): el control ya lo hizo la función del servidor (owner_mfa_ok_for); hoy solo pasa por acá
-- is_real_owner(p_actor) de anonymize_and_detach_user, que solo puede llamar la clave de servicio.
-- Cualquier otro caso se trata como sesión sin segundo paso.
create or replace function private.owner_mfa_ok(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_user is null then false
    when p_user = auth.uid() and coalesce(auth.jwt()->>'aal', '') = 'aal2' then true
    when auth.uid() is null and coalesce(auth.jwt()->>'role', '') <> 'anon' then true
    else not coalesce((select m.strict from private.mfa_policy m where m.id), false)
         and not exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp')
  end
$$;
revoke all on function private.owner_mfa_ok(uuid) from public;
grant execute on function private.owner_mfa_ok(uuid) to anon, authenticated, service_role;

-- Para las funciones del servidor: ellas verifican el token del usuario con Supabase Auth y pasan su aal.
create or replace function public.owner_mfa_ok_for(p_user uuid, p_aal text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user is not null and (
    coalesce(p_aal, '') = 'aal2'
    or (not coalesce((select m.strict from private.mfa_policy m where m.id), false)
        and not exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp')))
$$;
revoke all on function public.owner_mfa_ok_for(uuid, text) from public, anon, authenticated;
grant execute on function public.owner_mfa_ok_for(uuid, text) to service_role;

create or replace function private.has_role(p_event uuid, p_role public.app_role)
returns boolean language sql stable security definer set search_path to 'public', 'extensions' as $$
  select exists (select 1 from event_roles
                 where user_id = auth.uid() and event_id = p_event and role = p_role and active)
     and (p_role <> 'owner' or private.owner_mfa_ok());
$$;

create or replace function private.is_any_owner()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from event_roles r join events e on e.id = r.event_id
                  where r.user_id = auth.uid() and r.role = 'owner' and r.active and not e.is_sandbox)
     and private.owner_mfa_ok()
$$;

create or replace function private.my_owned_events()
returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select event_id from event_roles where user_id = (select auth.uid()) and role = 'owner' and active
     and private.owner_mfa_ok();
$$;

create or replace function private.is_real_owner(p_user uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from event_roles r join events e on e.id = r.event_id
                  where r.user_id = p_user and r.role = 'owner' and r.active and not e.is_sandbox)
     and private.owner_mfa_ok(p_user)
$$;

create or replace function public.owner_health(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'private' as $function$
begin
  if not exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.role = 'owner' and r.active)
     or not private.owner_mfa_ok() then
    raise exception 'Solo un dueño puede ver las alarmas.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', key, 'titulo', title, 'detalle', body, 'url', url))
                     from private.health_problems() where event_id = p_event), '[]'::jsonb);
end $function$;

create or replace function public.refunds_pending(p_event uuid)
returns table(order_id uuid, payment_id text, motivo text, total integer, buyer_name text, at timestamp with time zone)
language sql stable security definer set search_path to 'public', 'extensions' as $function$
  select p.order_id, p.provider_payment_id,
         coalesce(a.action, case when o.mp_payment_id is distinct from p.provider_payment_id then 'pago.duplicado' else 'pago.sin_entrada' end),
         round(p.amount)::int, o.buyer_name, coalesce(p.approved_at, p.created_at)
    from payment_attempts p
    join orders o on o.id = p.order_id
    left join lateral (
      select l.action from audit_log l
       where l.entity = 'orders' and l.entity_id = p.order_id::text
         and l.detail->>'mp_payment_id' = p.provider_payment_id
         and l.action in ('pago.sin_cupo', 'pago.monto_distinto', 'pago.duplicado')
       order by l.id desc limit 1
    ) a on true
   where p.event_id = p_event and p.provider = 'mercadopago' and p.status = 'approved'
     and ((o.mp_payment_id is distinct from p.provider_payment_id or o.status not in ('pagada', 'reembolsada')) and not (o.status = 'expirada' and o.mp_payment_id is not distinct from p.provider_payment_id and exists (select 1 from audit_log sv where sv.entity = 'orders' and sv.entity_id = p.order_id::text and sv.action = 'seña.vencida')))
     and exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role = 'owner')
     and private.owner_mfa_ok()
   order by coalesce(p.approved_at, p.created_at);
$function$;

drop policy if exists "mi perfil" on public.profiles;
create policy "mi perfil" on public.profiles for select to authenticated using (
  (id = (select auth.uid()))
  or (exists (select 1 from event_roles mine join event_roles theirs on theirs.event_id = mine.event_id
               where mine.user_id = (select auth.uid()) and mine.role = 'owner'::app_role and mine.active
                 and theirs.user_id = profiles.id)
      and (select private.owner_mfa_ok()))
);
