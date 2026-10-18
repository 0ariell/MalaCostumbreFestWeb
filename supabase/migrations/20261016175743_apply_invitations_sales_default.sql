-- Copia fiel de lo aplicado en producción.
create or replace function private.apply_invitations(p_user uuid,p_email text,p_event uuid default null) returns integer language plpgsql security definer set search_path=public,extensions as $f$
declare inv record; v_name text; v_code text; n int:=0;
begin
select name into v_name from profiles where id=p_user;
for inv in select * from event_invitations where email=lower(btrim(p_email)) and accepted_at is null and revoked_at is null and (p_event is null or event_id=p_event) for update loop
insert into event_roles(user_id,event_id,role,parent_id,active) values(p_user,inv.event_id,inv.role,inv.parent_id,true)
on conflict(user_id,event_id,role) do update set active=true,parent_id=coalesce(excluded.parent_id,event_roles.parent_id);
if inv.role in ('rrpp','organizador') and not exists(select 1 from promoters where user_id=p_user and event_id=inv.event_id) then
v_code:=private.unique_promoter_code(inv.event_id,coalesce(nullif(v_name,''),nullif(inv.name,''),split_part(p_email,'@',1)));
insert into promoters(user_id,event_id,code,slug,can_sell) values(p_user,inv.event_id,v_code,lower(v_code),inv.role='organizador');
end if;
update event_invitations set accepted_at=now(),accepted_user=p_user where id=inv.id;
n:=n+1;
end loop;
return n;
end $f$;
revoke execute on function private.apply_invitations(uuid,text,uuid) from public,anon,authenticated;
