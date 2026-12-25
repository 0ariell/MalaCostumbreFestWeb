\set ON_ERROR_STOP on
-- 25/12/2026: las listas de puerta viejas y order_money ya no se llaman desde afuera; la puerta sigue con la v5.
do $$ declare f text; begin
  foreach f in array array['door_list_v2', 'door_list_v3', 'door_list_v4', 'order_money'] loop
    if has_function_privilege('authenticated', format('public.%s(uuid)', f), 'execute') or has_function_privilege('anon', format('public.%s(uuid)', f), 'execute')
      then raise exception 'FALLÓ: % sigue abierta', f; end if;
  end loop;
  if not has_function_privilege('authenticated', 'public.door_list_v5(uuid)', 'execute') then raise exception 'FALLÓ: la puerta se quedó sin lista'; end if;
  -- La clave del respaldo: 64 caracteres, y la función la acepta.
  if not public.backup_worker_authorize((select worker_token from private.backup_state where id = 1)) then raise exception 'FALLÓ: la clave nueva del respaldo no sirve'; end if;
end $$;
\echo 'OK: funciones viejas cerradas'
