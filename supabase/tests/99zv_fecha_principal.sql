-- F6.2: la fecha principal la decide la base (principal_event), sin ids fijos en el código.
begin;
-- Se ocultan y se pasan a borrador las fechas que hayan dejado otras pruebas: acá solo cuentan las de este archivo.
update public.events set status = 'borrador', settings = coalesce(settings, '{}') || '{"web_hidden":true}',
  starts_at = now() - interval '400 days', ends_at = now() - interval '399 days';
insert into public.events (id, name, starts_at, ends_at, venue, capacity, status, settings, is_sandbox)
values
  ('fe000000-0000-4000-8000-000000000001', 'Pasada', now() - interval '10 days', now() - interval '9 days', 'A', 10, 'en_venta', '{}', false),
  ('fe000000-0000-4000-8000-000000000002', 'Más vieja', now() - interval '20 days', now() - interval '19 days', 'A', 10, 'pausada', '{}', false),
  ('fe000000-0000-4000-8000-000000000003', 'Prueba', now() + interval '1 day', now() + interval '2 days', 'A', 10, 'en_venta', '{}', true),
  ('fe000000-0000-4000-8000-000000000004', 'Borrador próximo', now() + interval '2 days', now() + interval '3 days', 'A', 10, 'borrador', '{}', false);

set local role anon;
do $$ begin
  -- Sin nada próximo que no sea borrador ni prueba: la última que pasó (no la más vieja, no la de prueba, no el borrador).
  if public.principal_event() is distinct from 'fe000000-0000-4000-8000-000000000001' then
    raise exception 'Sin próximas: tenía que ser la última que pasó, fue %', public.principal_event(); end if;
end $$;
reset role;

-- Una fecha oculta en la web nunca sale por acá (ni próxima ni pasada): no se publica su id.
insert into public.events (id, name, starts_at, ends_at, venue, capacity, status, settings)
values ('fe000000-0000-4000-8000-000000000005', 'Próxima oculta', now() + interval '5 days', now() + interval '6 days', 'A', 10, 'en_venta', '{"web_hidden":true}'),
       ('fe000000-0000-4000-8000-000000000007', 'Pasada oculta', now() - interval '2 days', now() - interval '1 day', 'A', 10, 'en_venta', '{"web_hidden":true}');
set local role anon;
do $$ begin
  if public.principal_event() is distinct from 'fe000000-0000-4000-8000-000000000001' then
    raise exception 'Las ocultas no cuentan, fue %', public.principal_event(); end if;
end $$;
reset role;

-- Una a la venta en la web gana aunque sea posterior: es la misma que abre la portada.
insert into public.events (id, name, starts_at, ends_at, venue, capacity, status, settings)
values ('fe000000-0000-4000-8000-000000000006', 'A la venta', now() + interval '8 days', now() + interval '9 days', 'A', 10, 'en_venta', '{}');
set local role anon;
do $$ begin
  if public.principal_event() is distinct from 'fe000000-0000-4000-8000-000000000006' then
    raise exception 'La que está a la venta en la web, fue %', public.principal_event(); end if;
  if public.principal_event() is distinct from (public.public_home()->'event'->>'id')::uuid then
    raise exception 'Tiene que coincidir con la portada sin fecha'; end if;
end $$;
reset role;

-- Una fecha borrada con ventas no vuelve a ser la principal.
insert into private.retired_events (event_id) values ('fe000000-0000-4000-8000-000000000006'), ('fe000000-0000-4000-8000-000000000005');
set local role anon;
do $$ begin
  if public.principal_event() is distinct from 'fe000000-0000-4000-8000-000000000001' then
    raise exception 'Las borradas no cuentan, fue %', public.principal_event(); end if;
end $$;
reset role;

-- Sin ninguna fecha pública (base nueva o todas ocultas): la real más reciente (acá el borrador próximo); nunca la de prueba.
insert into private.retired_events (event_id) values ('fe000000-0000-4000-8000-000000000001'), ('fe000000-0000-4000-8000-000000000002');
set local role anon;
do $$ begin
  if public.principal_event() is distinct from 'fe000000-0000-4000-8000-000000000004' then
    raise exception 'Sin públicas: la real más reciente, fue %', public.principal_event(); end if;
end $$;
reset role;
rollback;
