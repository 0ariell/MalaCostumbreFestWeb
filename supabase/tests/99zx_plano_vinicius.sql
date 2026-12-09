-- F6.3: la migración que carga el plano de Vinicius como dato. Se corre de nuevo sobre una fecha con ese id y el
-- formato viejo (en la base de pruebas no existe), y sobre una con otro plano, que no se toca.
begin;
insert into public.events (id, name, starts_at, venue, capacity, status, settings)
values ('29d20090-8c2b-4d60-8da6-846965cf7531', 'Vinicius', now() - interval '10 days', 'Vinicius', 100, 'finalizado', '{"venue_plan":{"layout":"legacy_vinicius"},"otro":1}'),
       ('fd000000-0000-4000-8000-000000000021', 'Otra', now() + interval '1 day', 'Club', 100, 'en_venta', '{"venue_plan":{"layout":"legacy_vinicius"}}');
\i supabase/migrations/20261209200100_plano_vinicius.sql
do $$ declare p jsonb := (select settings->'venue_plan' from public.events where id = '29d20090-8c2b-4d60-8da6-846965cf7531');
begin
  if p->>'layout' <> 'image' or p->>'image' <> '/brand/mapa-vinicius.jpg' or jsonb_array_length(p->'tables') <> 7
     or p->'tables'->0->>'ticketTypeId' <> 'e4180fa6-e9bb-41ac-8ed1-7d3e64c08e1e' or p->'tables'->6->>'n' <> '7' then
    raise exception 'El plano de Vinicius no quedó cargado: %', p; end if;
  if (select settings->>'otro' from public.events where id = '29d20090-8c2b-4d60-8da6-846965cf7531') <> '1' then
    raise exception 'Se pisaron otros ajustes de Vinicius'; end if;
  if (select settings->'venue_plan' from public.events where id = 'fd000000-0000-4000-8000-000000000021') <> '{"layout":"legacy_vinicius"}'::jsonb then
    raise exception 'Se tocó otra fecha'; end if;
end $$;
-- Correrla otra vez no cambia nada (ya no tiene el formato viejo).
\i supabase/migrations/20261209200100_plano_vinicius.sql
rollback;
