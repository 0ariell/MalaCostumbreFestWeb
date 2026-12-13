-- F9.1: los poderes de dueño piden el segundo paso (aal2) cuando la cuenta lo activó, o a todas con "estricto".
-- Usa los datos de 10_rls_and_rpc.sql (owner = …001 del evento e…001).
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set own '00000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid, aal text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false), set_config('request.jwt.claim.aal', aal, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

\echo 'DP1. Sin 2FA activado y sin "estricto": el dueño sigue siendo dueño (período para activarlo)'
set role authenticated;
select pg_temp.as_user(:'own', 'aal1');
select pg_temp.check(private.is_owner(:'ev') and private.is_any_owner(), 'aal1 sin factor: dueño');
select pg_temp.check(exists (select 1 from private.my_owned_events()), 've sus fechas');
reset role;

\echo 'DP2. Con 2FA activado, una sesión sin el segundo paso no es dueña'
insert into auth.mfa_factors (user_id, status) values (:'own', 'verified');
set role authenticated;
select pg_temp.as_user(:'own', 'aal1');
select pg_temp.check(not private.is_owner(:'ev') and not private.is_any_owner(), 'aal1 con factor: no es dueño');
select pg_temp.check(not exists (select 1 from private.my_owned_events()), 'no ve las entradas ni billeteras de nadie');
select pg_temp.check(pg_temp.err(format('select owner_health(%L)', :'ev')) like 'Solo un dueño%', 'owner_health lo frena');
select pg_temp.check(not exists (select 1 from refunds_pending(:'ev')) , 'devoluciones pendientes: nada');
select pg_temp.check(not exists (select 1 from profiles where id <> :'own'::uuid), 'no ve perfiles del equipo');
select pg_temp.check(pg_temp.err(format('update events set address = %L where id = %L', 'X', :'ev')) = 'SIN ERROR'
  and (select address from events where id = :'ev') <> 'X', 'el cambio a la fecha no se aplica: la regla no lo deja escribir como dueño');
reset role;

\echo 'DP3. Con el segundo paso (aal2) vuelve a ser dueño'
set role authenticated;
select pg_temp.as_user(:'own', 'aal2');
select pg_temp.check(private.is_owner(:'ev') and private.is_any_owner(), 'aal2: dueño');
select pg_temp.check(pg_temp.err(format('select owner_health(%L)', :'ev')) = 'SIN ERROR', 'owner_health anda');
select pg_temp.check(exists (select 1 from profiles where id <> :'own'::uuid), 've el equipo');
reset role;

\echo 'DP4. Con "estricto" prendido, tampoco sirve una cuenta sin 2FA (y otros roles no cambian)'
delete from auth.mfa_factors where user_id = :'own';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'puerta-2fa@mail.com') on conflict do nothing;
insert into event_roles (user_id, event_id, role, active) values ('00000000-0000-0000-0000-0000000000d1', :'ev', 'puerta', true) on conflict do nothing;
update private.mfa_policy set strict = true;
set role authenticated;
select pg_temp.as_user(:'own', 'aal1');
select pg_temp.check(not private.is_owner(:'ev'), 'estricto: aal1 sin factor no es dueño');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1', 'aal1');
select pg_temp.check(private.has_role(:'ev', 'puerta'), 'la puerta no necesita 2FA');
reset role;

\echo 'DP5. Funciones del servidor: owner_mfa_ok_for solo con la clave de servicio'
select pg_temp.check(not public.owner_mfa_ok_for(:'own', 'aal1') and public.owner_mfa_ok_for(:'own', 'aal2'), 'estricto: aal1 no, aal2 sí');
insert into auth.mfa_factors (user_id, status) values (:'own', 'verified');
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.aal', '', false), set_config('request.jwt.claim.role', 'service_role', false);
select pg_temp.check(private.is_real_owner(:'own'), 'clave de servicio (la función ya controló): dueño');
select set_config('request.jwt.claim.role', 'anon', false);
select pg_temp.check(not private.is_real_owner(:'own'), 'anónimo: no');
select set_config('request.jwt.claim.role', '', false);
delete from auth.mfa_factors where user_id = :'own';
update private.mfa_policy set strict = false;
select pg_temp.check(public.owner_mfa_ok_for(:'own', null), 'sin estricto y sin factor: sí');
select pg_temp.check(not public.owner_mfa_ok_for(null, 'aal2'), 'sin usuario: no');
select pg_temp.check(not has_function_privilege('authenticated', 'public.owner_mfa_ok_for(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.owner_mfa_ok_for(uuid, text)', 'execute'), 'solo la clave de servicio la llama');
select pg_temp.check(not has_table_privilege('authenticated', 'private.mfa_policy', 'select'), 'nadie con sesión lee ni cambia "estricto"');

select set_config('request.jwt.claim.aal', '', false);
\echo 'OK: 2FA de dueños'
