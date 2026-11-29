begin;
insert into public.events (id, name, starts_at, ends_at, venue, capacity, status, settings)
values
  ('aa000000-0000-4000-8000-000000000001', 'Primera', now() - interval '2 hours', now() + interval '1 hour', 'Club Uno', 10, 'en_venta', '{}'),
  ('aa000000-0000-4000-8000-000000000002', 'Segunda', now() + interval '1 day', now() + interval '2 days', 'Club Dos', 10, 'pausada', '{}'),
  ('aa000000-0000-4000-8000-000000000003', 'Oculta', now() - interval '3 hours', now() + interval '1 hour', 'Club Tres', 10, 'en_venta', '{"web_hidden":true}'),
  ('aa000000-0000-4000-8000-000000000004', 'Vencida', now() - interval '4 hours', now() - interval '1 hour', 'Club Cuatro', 10, 'en_venta', '{}');
-- Las pruebas anteriores pueden dejar fechas visibles en la base descartable.
update public.events set settings = settings || '{"web_hidden":true}'
where id::text not like 'aa000000-0000-4000-8000-00000000000%';

set local role anon;
do $$ begin
  if public.public_home()->'event'->>'name' is distinct from 'Primera' then raise exception 'Portada inicial incorrecta'; end if;
  if public.public_home('aa000000-0000-4000-8000-000000000002')->'event'->>'status' is distinct from 'pausada' then raise exception 'Una fiesta publicada puede estar sin venta'; end if;
  if public.public_home('aa000000-0000-4000-8000-000000000004')->'event' is distinct from 'null'::jsonb then raise exception 'El enlace vencido debe quedar sin fiesta'; end if;
end $$;
reset role;

update public.events set status = 'finalizado' where id = 'aa000000-0000-4000-8000-000000000001';
do $$ begin
  if public.public_home()->'event'->>'name' is distinct from 'Segunda' then raise exception 'La portada debe avanzar'; end if;
  begin
    perform public.create_order_for('aa000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000004',
      '[{}]', '{"name":"Persona de prueba","dni":"12345678","email":"cliente@example.com"}');
    raise exception 'Se aceptó una nueva compra después del cierre';
  exception when sqlstate '22023' then
    if sqlerrm <> 'La fecha ya terminó.' then raise; end if;
  end;
end $$;
update public.events set status = 'finalizado' where id = 'aa000000-0000-4000-8000-000000000002';
do $$ begin
  if public.public_home()->'event' is distinct from 'null'::jsonb then raise exception 'La portada debe quedar sin fecha'; end if;
end $$;
rollback;
