-- APLICADA en Supabase el 13/10/2026 (versión 20261014011402) · transferir entradas.
-- Transferir una entrada (plan 13 · A.1.8 / etapa 6.3 del plan maestro).
-- La persona le pasa la entrada a otra con nombre, DNI y mail, hasta X horas antes (ajuste del evento).
-- El QR anterior deja de valer (se cambia la clave de la entrada). Si la otra persona no tiene cuenta,
-- la entrada aparece en su "Mis entradas" apenas se registra con ese mail.
create or replace function public.transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_t tickets; v_to uuid; v_deadline int; v_starts timestamptz;
  v_name text := btrim(coalesce(p_to_name, ''));
  v_dni text := regexp_replace(coalesce(p_to_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_to_email, '')));
begin
  select * into v_t from tickets where id = p_ticket and owner_id = auth.uid() and status = 'valida' for update;
  if not found then raise exception 'Esta entrada no es tuya o ya no es válida.' using errcode = '42501'; end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido de la otra persona.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if v_email = lower((select email from profiles where id = auth.uid())) then raise exception 'Esa entrada ya es tuya.' using errcode = '22023'; end if;
  select coalesce((settings->>'transfer_deadline_hours')::int, 24), starts_at into v_deadline, v_starts from events where id = v_t.event_id;
  if v_starts - make_interval(hours => v_deadline) < now() then
    raise exception 'Ya pasó el límite para transferir (% horas antes de la fiesta).', v_deadline using errcode = '22023';
  end if;
  if exists (select 1 from blacklist where event_id = v_t.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No se puede transferir a esa persona.' using errcode = '42501';
  end if;
  select id into v_to from profiles where lower(email) = v_email;
  update tickets set owner_id = v_to, holder_name = v_name, holder_dni = v_dni, holder_email = v_email, transfers = transfers + 1
   where id = p_ticket;
  update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now() where ticket_id = p_ticket;
  perform private.audit(v_t.event_id, 'entrada.transferir', 'ticket', p_ticket::text, jsonb_build_object('a', v_name));
end $$;
revoke execute on function public.transfer_ticket(uuid, text, text, text) from public, anon;
grant execute on function public.transfer_ticket(uuid, text, text, text) to authenticated;

-- Al registrarse: también reclama entradas transferidas a su mail (no solo las vendidas en efectivo).
create or replace function private.trg_profile_invitations() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.email is not null then
    perform private.apply_invitations(new.id, new.email);
    update tickets set owner_id = new.id
     where owner_id is null and status <> 'anulada' and lower(holder_email) = lower(new.email);
    update orders set buyer_id = new.id
     where channel = 'efectivo' and lower(buyer_email) = lower(new.email) and buyer_id = created_by and created_by <> new.id;
  end if;
  return null;
end $$;
