-- La respuesta de cada ingreso grupal contiene los IDs y horarios confirmados.
-- El bloqueo del titular serializa los puestos y también el reparto de su grupo.
create or replace function private.pass_enter(p_pass uuid, p_count int, p_gate text, p_device text, p_offline boolean, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_l tickets;
  v_size int;
  v_used int;
  v_left int;
  v_k int := 0;
  v_m record;
  v_r jsonb;
  v_type text;
  v_vip boolean;
  v_last timestamptz;
  v_admissions jsonb := '[]'::jsonb;
begin
  select * into v_l from tickets where id = p_pass for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_l.event_id, 'puerta') and not private.is_owner(v_l.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;

  -- Luego del titular se bloquean los miembros en un orden estable. Así el
  -- recuento y la selección se hacen sobre el estado que realmente se va a usar.
  perform 1 from tickets where pass_id = p_pass order by id for update;
  select count(*) filter (where status <> 'anulada'), count(*) filter (where status = 'usada'),
         count(*) filter (where status = 'valida'), max(used_at)
    into v_size, v_used, v_left, v_last from tickets where pass_id = p_pass;
  select tt.name, tt.vip into v_type, v_vip from ticket_types tt where tt.id = v_l.ticket_type_id;
  if v_size = 0 then return jsonb_build_object('ok', false, 'reason', 'anulada'); end if;
  if exists (select 1 from blacklist where event_id = v_l.event_id and dni = v_l.holder_dni) then
    return jsonb_build_object('ok', false, 'reason', 'blacklist', 'name', v_l.holder_name);
  end if;
  if v_left = 0 then return jsonb_build_object('ok', false, 'reason', 'usada', 'name', v_l.holder_name, 'used_at', v_last, 'size', v_size); end if;
  if p_count is null then
    return jsonb_build_object('ok', true, 'pending', true, 'group', true, 'pass_id', p_pass, 'name', v_l.holder_name, 'dni', v_l.holder_dni,
                              'size', v_size, 'used', v_used, 'remaining', v_left, 'type', v_type, 'vip', coalesce(v_vip, false));
  end if;
  for v_m in select id from tickets where pass_id = p_pass and status = 'valida'
             order by (id = p_pass) desc, id limit greatest(p_count, 1) loop
    v_r := check_in(v_m.id, p_gate, p_device, p_offline, p_at);
    if not (v_r->>'ok')::boolean then return v_r; end if;
    v_k := v_k + 1;
    v_admissions := v_admissions || jsonb_build_array(jsonb_build_object('ticket_id', v_m.id, 'at', p_at));
  end loop;
  return jsonb_build_object('ok', true, 'group', true, 'pass_id', p_pass, 'name', v_l.holder_name, 'dni', v_l.holder_dni,
                            'admitted', v_k, 'admissions', v_admissions, 'size', v_size, 'used', v_used + v_k,
                            'remaining', v_left - v_k, 'type', v_type, 'vip', coalesce(v_vip, false));
end $$;

revoke execute on function private.pass_enter(uuid, int, text, text, boolean, timestamptz) from public, anon, authenticated;
