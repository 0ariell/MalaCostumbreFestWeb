-- Reutiliza la invitación aceptada/revocada cuando se vuelve a invitar a un miembro sin acceso activo.
-- Conserva el usuario, código de pública e historial; no permite duplicar invitaciones pendientes.
create function public.owner_reinvite_team_member(p_event uuid,p_email text,p_role public.app_role,p_name text default '',p_parent uuid default null)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare inv event_invitations; v_user uuid; v_applied integer;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede invitar al equipo.' using errcode='42501'; end if;
  if p_role='cliente' then raise exception 'Elegí un rol del equipo.' using errcode='22023'; end if;
  select * into inv from event_invitations where event_id=p_event and email=lower(btrim(p_email)) and role=p_role for update;
  if not found then raise exception 'Recargá la lista y volvé a invitar.' using errcode='22023'; end if;
  select id into v_user from profiles where lower(email)=inv.email;
  if exists(select 1 from event_roles where event_id=p_event and user_id=v_user and role=p_role and active) then
    raise exception 'Esa persona ya tiene ese acceso activo.' using errcode='22023';
  end if;
  if inv.accepted_at is null and inv.revoked_at is null then
    raise exception 'Ya hay una invitación pendiente. Usá Reenviar invitación.' using errcode='22023';
  end if;
  if p_parent is not null and (p_role<>'rrpp' or not exists(select 1 from event_roles where event_id=p_event and user_id=p_parent and role='organizador' and active)) then
    raise exception 'Elegí un organizador activo de esta fiesta.' using errcode='22023';
  end if;
  update event_invitations set name=coalesce(nullif(btrim(p_name),''),inv.name),parent_id=p_parent,
    revoked_at=null,accepted_at=null,accepted_user=null,created_by=auth.uid() where id=inv.id;
  if v_user is not null then v_applied:=private.apply_invitations(v_user,inv.email,p_event); end if;
  perform private.mail_enqueue(p_event,'equipo',inv.email,null,null,'equipo:reinvitacion:'||inv.id||':'||gen_random_uuid(),inv.id);
  insert into audit_log(event_id,actor_id,action,entity,entity_id,detail)
    values(p_event,auth.uid(),'equipo.reinvitado','event_invitations',inv.id::text,jsonb_build_object('rol',p_role,'aplicada',coalesce(v_applied,0)>0));
  return jsonb_build_object('applied',coalesce(v_applied,0)>0);
end $$;
revoke all on function public.owner_reinvite_team_member(uuid,text,public.app_role,text,uuid) from public,anon;
grant execute on function public.owner_reinvite_team_member(uuid,text,public.app_role,text,uuid) to authenticated;
