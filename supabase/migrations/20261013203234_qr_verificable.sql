-- APLICADA en Supabase el 13/10/2026 (versión 20261013203234) · QR verificable con y sin señal.
-- QR verificable en la puerta, con y sin señal (plan 13 · C.1).
--
-- Antes: el QR se firmaba con el secreto de la entrada, pero la lista sin señal de la puerta recibía
-- sha256(secreto): sin señal no se podía verificar la firma (solo mirar el número de entrada, que está
-- impreso debajo del QR). Y en línea no había ninguna función que verificara el QR.
--
-- Ahora: clave de verificación K = sha256(secreto) en hex.
--   · El dueño de la entrada recibe K (my_ticket_secrets / my_bootstrap) y firma el QR con K.
--   · La puerta sin señal recibe K de cada entrada (door_offline_list.secret_hash, que ya era K)
--     y verifica la firma en el celular.
--   · En línea, check_in_token verifica firma y ventana en la base y registra el ingreso.
-- El secreto crudo nunca sale de la base. Riesgo aceptado: un celular de puerta robado con la lista
-- bajada podría firmar QR (son celulares del equipo y la lista se borra después). Fase D: firma con
-- clave pública por entrada.
-- Se cambia ANTES de abrir la venta: no hay QR de compradores reales todavía.

create or replace function private.qr_key(p_secret text) returns text
language sql immutable set search_path = extensions as $$ select encode(extensions.digest(p_secret, 'sha256'), 'hex') $$;

create or replace function public.my_ticket_secrets() returns table (ticket_id uuid, secret text)
language sql stable security definer set search_path = public, extensions as $$
  select s.ticket_id, private.qr_key(s.secret) from ticket_secrets s join tickets t on t.id = s.ticket_id
   where t.owner_id = auth.uid() and t.status = 'valida';
$$;
revoke execute on function public.my_ticket_secrets() from public, anon;
grant execute on function public.my_ticket_secrets() to authenticated;

-- Ingreso en línea: verifica el QR (firma + ventana de 30 s) y registra el ingreso una sola vez.
-- Respuesta: { ok, reason?, name, dni, fijo } · fijo = QR del mail (no rota): pedir DNI.
create or replace function public.check_in_token(p_token text, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  parts text[] := string_to_array(btrim(coalesce(p_token, '')), '.');
  v_id uuid; v_win text; v_event uuid; v_key text; v_now bigint;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'MC1' then return jsonb_build_object('ok', false, 'reason', 'formato'); end if;
  begin v_id := parts[2]::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'formato'); end;
  v_win := parts[3];
  select t.event_id, private.qr_key(s.secret) into v_event, v_key
    from tickets t join ticket_secrets s on s.ticket_id = t.id where t.id = v_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_event, 'puerta') and not private.is_owner(v_event) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if left(encode(extensions.hmac(v_id::text || '.' || v_win, v_key, 'sha256'), 'hex'), 12) <> lower(parts[4]) then
    return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
  end if;
  if v_win <> 'S' then
    v_now := floor(extract(epoch from now()) / 30);
    -- Ventana actual ± 1 (relojes de celular desfasados). Más vieja = captura de pantalla.
    if v_win !~ '^[0-9]+$' or abs(v_win::bigint - v_now) > 1 then return jsonb_build_object('ok', false, 'reason', 'vencido'); end if;
  end if;
  return check_in(v_id, p_gate, p_device, false, now()) || jsonb_build_object('fijo', v_win = 'S');
end $$;
revoke execute on function public.check_in_token(text, text, text) from public, anon;
grant execute on function public.check_in_token(text, text, text) to authenticated;

comment on function public.door_offline_list(uuid) is 'Lista para la puerta sin señal. secret_hash = clave de verificación K = sha256(secreto): con ella se verifica la firma del QR en el celular.';
