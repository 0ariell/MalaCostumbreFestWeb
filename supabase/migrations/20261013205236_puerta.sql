-- APLICADA en Supabase el 13/10/2026 (versión 20261013205236) · lista de puerta y subida de ingresos sin señal.
-- Puerta real (plan 13 · C.2 / C.3).
-- door_list: lo que el celular de la puerta baja ANTES de abrir, para poder seguir sin señal.
--   Por entrada: titular, DNI, tipo, estado, si está bloqueada y la clave K para verificar el QR.
-- (door_offline_list queda por compatibilidad; esta trae además el tipo y los bloqueos.)
create or replace function public.door_list(p_event uuid)
returns table (ticket_id uuid, holder_name text, holder_dni text, type_name text, status ticket_status, blocked boolean, verify_key text, used_at timestamptz)
language sql stable security definer set search_path = public, extensions as $$
  select t.id, t.holder_name, t.holder_dni, tt.name, t.status,
         exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni),
         private.qr_key(s.secret), t.used_at
    from tickets t
    join ticket_secrets s on s.ticket_id = t.id
    join ticket_types tt on tt.id = t.ticket_type_id
   where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;
revoke execute on function public.door_list(uuid) from public, anon;
grant execute on function public.door_list(uuid) to authenticated;

-- Ingresos registrados sin señal: se suben al volver la señal. Idempotente por (entrada, momento):
-- si el mismo ingreso se sube dos veces no duplica; si la entrada ya había entrado por otra puerta,
-- devuelve "usada" con la hora (se avisa como duplicado para revisar).
create or replace function public.door_sync(p_items jsonb, p_gate text, p_device text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item jsonb; v_res jsonb; v_ok int := 0; v_dup jsonb := '[]'; v_t tickets;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    select * into v_t from tickets where id = (v_item->>'ticket_id')::uuid;
    if found and v_t.status = 'usada' and v_t.used_at = (v_item->>'at')::timestamptz then v_ok := v_ok + 1; continue; end if;
    v_res := check_in((v_item->>'ticket_id')::uuid, p_gate, p_device, true, (v_item->>'at')::timestamptz);
    if (v_res->>'ok')::boolean then v_ok := v_ok + 1;
    else v_dup := v_dup || jsonb_build_array(jsonb_build_object('ticket_id', v_item->>'ticket_id', 'reason', v_res->>'reason', 'name', v_res->>'name', 'used_at', v_res->>'used_at'));
    end if;
  end loop;
  return jsonb_build_object('ok', v_ok, 'conflicts', v_dup);
end $$;
revoke execute on function public.door_sync(jsonb, text, text) from public, anon;
grant execute on function public.door_sync(jsonb, text, text) to authenticated;
