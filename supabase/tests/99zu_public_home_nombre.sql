-- F6.1: /e/<nombre> elige la fecha por su nombre pasado a link.
begin;
insert into public.events (id, name, starts_at, ends_at, venue, capacity, status, settings)
values
  ('ab000000-0000-4000-8000-000000000001', 'Mala Costumbre en Sucht', now() + interval '1 day', now() + interval '2 days', 'Sucht', 10, 'en_venta', '{}'),
  ('ab000000-0000-4000-8000-000000000002', 'Noche Ñandú Ácida!', now() + interval '3 days', now() + interval '4 days', 'Club', 10, 'en_venta', '{}');
update public.events set settings = settings || '{"web_hidden":true}' where id::text not like 'ab000000-0000-4000-8000-00000000000%';
do $$ begin
  if private.link_slug('Noche Ñandú Ácida!') <> 'noche-nandu-acida' then raise exception 'link_slug: %', private.link_slug('Noche Ñandú Ácida!'); end if;
end $$;
set local role anon;
do $$ declare h jsonb; begin
  h := public.public_home('noche-nandu-acida');
  if h->'event'->>'id' is distinct from 'ab000000-0000-4000-8000-000000000002' then raise exception 'No eligió por nombre: %', h->'event'; end if;
  if public.public_home('MALA-COSTUMBRE-EN-SUCHT')->'event'->>'name' is distinct from 'Mala Costumbre en Sucht' then raise exception 'Mayúsculas'; end if;
  if public.public_home('no-existe')->'event' is distinct from 'null'::jsonb then raise exception 'Un nombre que no existe no elige fecha'; end if;
  if not exists (select 1 from jsonb_array_elements(public.public_home()->'events') e where e->>'name_slug' = 'mala-costumbre-en-sucht') then raise exception 'Falta name_slug en la lista'; end if;
  -- Lo de antes sigue igual: sin fecha, la más próxima; por id, esa.
  if public.public_home()->'event'->>'name' is distinct from 'Mala Costumbre en Sucht' then raise exception 'Portada inicial'; end if;
end $$;
reset role;
rollback;
