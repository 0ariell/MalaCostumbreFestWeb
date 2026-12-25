-- Auditoría del 25/12/2026 (OK del dueño): se cierran cuatro funciones que la web ya no llama y se renueva la clave del respaldo.
--
-- La puerta usa door_list_v5 desde el 23/12; order_money nunca tuvo pantalla. Quedan en la base (no se borran), solo sin permiso
-- para las cuentas. Una pestaña de la puerta abierta desde antes del 23/12 no puede bajar la lista hasta recargar.
-- Volver atrás:
--   grant execute on function public.door_list_v2(uuid), public.door_list_v3(uuid), public.door_list_v4(uuid), public.order_money(uuid) to authenticated;
revoke execute on function public.door_list_v2(uuid), public.door_list_v3(uuid), public.door_list_v4(uuid), public.order_money(uuid)
  from public, anon, authenticated;

-- Clave entre la base y la función respaldo-archivo. Vive solo en esta tabla: la función la compara acá, no hay copia que actualizar.
-- No hace falta volver atrás (y la anterior no se guarda).
update private.backup_state set worker_token = encode(extensions.gen_random_bytes(32), 'hex') where id = 1;
