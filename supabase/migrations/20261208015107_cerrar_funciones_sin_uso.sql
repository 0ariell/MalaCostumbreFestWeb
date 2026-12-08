-- Plan de escalado F2.5 (parte 2): se cierran 17 funciones que nadie llama desde afuera.
-- Evidencia (docs/api.md): no aparecen en el código (src/, worker/, supabase/functions/) y en pg_stat_statements no
-- sumaron ninguna llamada por la API entre el inventario del 01/12 y el 08/12 (las que tenían llamadas viejas siguen
-- con el mismo número). Casi todas son versiones viejas reemplazadas por una `_v2` o por la caja nueva.
-- No se borran: solo dejan de poder llamarse por /rest/v1/rpc. Las que otra función llama por dentro (bar_lookup desde
-- bar_lookup_v2_core, create_benefit desde create_benefit_v2) siguen andando, porque esas corren como su dueño.
-- `catalog_batches` NO se cierra: la usa por dentro `ticket_catalog` (catálogo público, corre como quien la llama).
-- `service_role` (funciones del servidor) conserva el permiso.
-- Volver atrás (todas o la que haga falta):
--   grant execute on function public.<firma> to authenticated;
-- Ninguna estaba abierta para anon. Excepción: `bar_charge(uuid,uuid,jsonb,text,text)` (5 argumentos) ya estaba cerrada
-- antes (solo service_role): no se vuelve a abrir.

do $$
declare f text;
begin
  foreach f in array array[
    'public.add_guest(uuid,text,text,public.guest_kind)',
    'public.bar_charge(uuid,uuid,jsonb,text,text,uuid)',
    'public.bar_charge(uuid,uuid,jsonb,text,text)',
    'public.bar_close(uuid,text,integer,text)',
    'public.bar_lookup(text)',
    'public.bar_void(uuid)',
    'public.cash_void(uuid)',
    'public.check_in_token(text,text,text)',
    'public.create_benefit(uuid,text,text,integer,uuid,integer,integer,uuid,integer,text,text,timestamp with time zone)',
    'public.data_version(uuid)',
    'public.door_guests(uuid)',
    'public.door_list(uuid)',
    'public.guest_admit(uuid,text,timestamp with time zone)',
    'public.mail_set_reply_to(uuid,text)',
    'public.owner_guest_set_scopes(uuid,uuid,text[])',
    'public.receive_cash(uuid,uuid,integer)',
    'public.reconcile_cash(uuid)',
    'public.remove_guest(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
