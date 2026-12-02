-- Repartir lugares tiene el mismo límite que transferir (settings.transfer_deadline_hours, 24 h por defecto).
-- Por qué: repartir le cambia el QR a esos lugares, y la puerta trabaja sin señal con la lista que bajó antes
-- de abrir. Pasado el límite, el grupo entra con el QR del titular (o el QR fijo del mail) y se cuenta en la puerta.
create or replace function public.split_pass(p_pass uuid, p_count int, p_to_email text, p_to_name text, p_to_dni text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_l tickets; v_left int; v_new uuid; v_ids uuid[]; v_to uuid; v_deadline int; v_starts timestamptz;
  v_name text := btrim(coalesce(p_to_name, ''));
  v_dni text := regexp_replace(coalesce(p_to_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_to_email, '')));
begin
  select * into v_l from tickets where id = p_pass and pass_id = p_pass and owner_id = auth.uid() for update;
  if not found then raise exception 'Este grupo no es tuyo.' using errcode = '42501'; end if;
  select coalesce((settings->>'transfer_deadline_hours')::int, 24), starts_at into v_deadline, v_starts from events where id = v_l.event_id;
  if v_starts - make_interval(hours => v_deadline) < now() then
    raise exception 'Ya pasó el límite para repartir (% horas antes de la fiesta).', v_deadline using errcode = '22023';
  end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido de la otra persona.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if exists (select 1 from blacklist where event_id = v_l.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No se puede pasar a esa persona.' using errcode = '42501';
  end if;
  select array_agg(id order by id) into v_ids from (
    select id from tickets where pass_id = p_pass and id <> p_pass and status = 'valida' order by id limit greatest(p_count, 0)) x;
  v_left := coalesce(array_length(v_ids, 1), 0);
  if p_count < 1 or v_left < p_count then raise exception 'Quedan % lugares para repartir.', v_left using errcode = '22023'; end if;
  v_new := v_ids[1];
  select id into v_to from profiles where lower(email) = v_email;
  update tickets set pass_id = v_new, owner_id = v_to, holder_email = v_email, wallet_id = null, seat_role = null,
         holder_name = case when id = v_new then v_name else 'Acompañante de ' || split_part(v_name, ' ', 1) end,
         holder_dni = case when id = v_new then v_dni else '—' end
   where id = any(v_ids);
  update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now() where ticket_id = any(v_ids);
  perform private.audit(v_l.event_id, 'grupo.repartir', 'ticket', p_pass::text, jsonb_build_object('a', v_name, 'cantidad', p_count));
  return v_new;
end $$;
revoke execute on function public.split_pass(uuid, int, text, text, text) from public, anon;
grant execute on function public.split_pass(uuid, int, text, text, text) to authenticated;
