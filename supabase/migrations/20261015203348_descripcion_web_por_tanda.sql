-- APLICADA en Supabase (versión 20261015203348).
-- Texto editable propio de cada tanda para la tarjeta pública.
alter table public.batches add column if not exists description text not null default '';
comment on column public.batches.description is 'Texto visible debajo del nombre de la tanda en la web; vacío = no se muestra.';

create or replace function public.create_ticket_type_with_batch(
  p_event uuid, p_name text, p_kind public.ticket_kind, p_description text,
  p_people_per_unit int, p_bar_credit int, p_max_per_order int,
  p_batch_name text, p_price int, p_quota int, p_service_fee int,
  p_free boolean, p_max_per_dni int, p_batch_description text default ''
) returns uuid
language plpgsql security invoker set search_path = public, extensions
as $$
declare v_type uuid;
begin
  if nullif(btrim(p_name), '') is null or nullif(btrim(p_batch_name), '') is null then
    raise exception using errcode = '23514', message = 'name must not be blank';
  end if;
  insert into public.ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order)
  values (p_event, btrim(p_name), p_kind, coalesce(p_description, ''), p_people_per_unit, p_bar_credit, p_max_per_order)
  returning id into v_type;
  insert into public.batches (ticket_type_id, name, description, price, quota, service_fee, free, max_per_dni)
  values (v_type, btrim(p_batch_name), coalesce(p_batch_description, ''), p_price, p_quota, p_service_fee, coalesce(p_free, false), p_max_per_dni);
  return v_type;
end $$;

grant execute on function public.create_ticket_type_with_batch(uuid,text,public.ticket_kind,text,int,int,int,text,int,int,int,boolean,int,text) to authenticated;
