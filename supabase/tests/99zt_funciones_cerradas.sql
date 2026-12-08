\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
\echo 'Funciones sin uso cerradas (08/12, F2.5)'

-- Nadie de afuera las puede llamar; el servidor (service_role) sí.
select pg_temp.check(not has_function_privilege('authenticated', f::regprocedure, 'execute')
                 and not has_function_privilege('anon', f::regprocedure, 'execute')
                 and has_function_privilege('service_role', f::regprocedure, 'execute'), 'cerrada: ' || f)
  from unnest(array[
    'public.add_guest(uuid,text,text,public.guest_kind)', 'public.bar_charge(uuid,uuid,jsonb,text,text,uuid)',
    'public.bar_charge(uuid,uuid,jsonb,text,text)', 'public.bar_close(uuid,text,integer,text)', 'public.bar_lookup(text)',
    'public.bar_void(uuid)', 'public.cash_void(uuid)', 'public.check_in_token(text,text,text)',
    'public.create_benefit(uuid,text,text,integer,uuid,integer,integer,uuid,integer,text,text,timestamp with time zone)',
    'public.data_version(uuid)', 'public.door_guests(uuid)', 'public.door_list(uuid)',
    'public.guest_admit(uuid,text,timestamp with time zone)', 'public.mail_set_reply_to(uuid,text)',
    'public.owner_guest_set_scopes(uuid,uuid,text[])', 'public.receive_cash(uuid,uuid,integer)',
    'public.reconcile_cash(uuid)', 'public.remove_guest(uuid)']) f;

-- Las que siguen en uso, abiertas como antes.
select pg_temp.check(has_function_privilege('anon', 'public.catalog_batches(uuid)', 'execute'), 'catalog_batches sigue abierta (la usa ticket_catalog)');
select pg_temp.check(has_function_privilege('anon', 'public.ticket_catalog(uuid)', 'execute'), 'ticket_catalog abierta');
select pg_temp.check(has_function_privilege('authenticated', 'public.bar_lookup_v2(text)', 'execute'), 'bar_lookup_v2 abierta');
select pg_temp.check(exists (select 1 from pg_proc where proname = 'create_benefit_v2' and has_function_privilege('authenticated', oid, 'execute')), 'create_benefit_v2 abierta');

-- El catálogo público sigue andando sin sesión (llama a catalog_batches por dentro).
set role anon;
select pg_temp.check(jsonb_typeof(public.ticket_catalog(id)) is not null, 'catálogo sin sesión') from events limit 1;
reset role;
