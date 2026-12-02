-- Copia fiel de lo aplicado en producción.
create or replace function public.owner_set_promoter_sales(p_event uuid,p_promoter uuid,p_enabled boolean) returns void language plpgsql security definer set search_path=public,extensions as $f$
declare old_state boolean;
begin
if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo owner puede gestionar ventas' using errcode='42501'; end if;
if p_event is null or p_promoter is null or p_enabled is null then raise exception 'Datos invalidos' using errcode='22023'; end if;
if auth.uid()=p_promoter then raise exception 'No podes modificar tu propio permiso' using errcode='42501'; end if;
select p.can_sell into old_state from public.promoters p where p.event_id=p_event and p.user_id=p_promoter and exists(select 1 from public.event_roles r where r.event_id=p_event and r.user_id=p_promoter and r.role='rrpp' and r.active) for update of p;
if not found then raise exception 'Publica no encontrada o inactiva' using errcode='22023'; end if;
if old_state is distinct from p_enabled then update public.promoters set can_sell=p_enabled where event_id=p_event and user_id=p_promoter; end if;
end $f$;
revoke all on function public.owner_set_promoter_sales(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.owner_set_promoter_sales(uuid,uuid,boolean) to authenticated;
