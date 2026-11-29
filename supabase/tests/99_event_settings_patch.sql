begin;
insert into public.events (id, name, starts_at, venue, capacity, status, settings)
values ('aa000000-0000-4000-8000-000000000011', 'Ajustes de prueba', now() + interval '1 day',
  'Club', 100, 'en_venta', '{"web_hidden":true,"otro_ajuste":{"v":1},"sector_capacity":{"comun":50,"vip":20}}');
insert into public.event_roles (event_id, user_id, role)
values ('aa000000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000001', 'owner');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.patch_event_settings('aa000000-0000-4000-8000-000000000011', '{"sector_capacity":{"vip":30}}');
select public.patch_event_settings('aa000000-0000-4000-8000-000000000011', '{"sector_capacity":{"comun":60},"door_enabled":false}');
update public.events set ends_at = starts_at + interval '8 hours'
  where id = 'aa000000-0000-4000-8000-000000000011';

do $$
declare
  saved jsonb;
begin
  select settings into saved from public.events where id = 'aa000000-0000-4000-8000-000000000011';
  if saved is distinct from '{"web_hidden":true,"otro_ajuste":{"v":1},"sector_capacity":{"comun":60,"vip":30},"door_enabled":false}'::jsonb then
    raise exception 'El parche pisó ajustes ajenos: %', saved;
  end if;
  if not exists (select 1 from public.events where id = 'aa000000-0000-4000-8000-000000000011' and ends_at > starts_at) then
    raise exception 'El dueño no pudo configurar el fin de la noche';
  end if;
  begin
    perform public.patch_event_settings('aa000000-0000-4000-8000-000000000011', '{"site_gate_enabled":true}');
    raise exception 'Se activó la espera sin hora';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.patch_event_settings('aa000000-0000-4000-8000-000000000011', '{"web_hidden":false}');
    raise exception 'Se modificó un ajuste que tiene su propia operación';
  exception when invalid_parameter_value then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
do $$ begin
  begin
    perform public.patch_event_settings('aa000000-0000-4000-8000-000000000011', '{"door_enabled":true}');
    raise exception 'Se permitió editar sin ser dueño';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
