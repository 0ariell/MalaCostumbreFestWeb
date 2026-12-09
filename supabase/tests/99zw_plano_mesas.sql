-- F6.3: el plano del lugar guarda cada mesa con número, tamaño y forma; la base rechaza lo que no sirve.
begin;
insert into public.events (id, name, starts_at, venue, capacity, status, settings)
values ('fd000000-0000-4000-8000-000000000001', 'Plano', now() + interval '1 day', 'Club', 100, 'en_venta', '{}'),
       ('fd000000-0000-4000-8000-000000000002', 'Otra fecha', now() + interval '2 days', 'Club', 100, 'en_venta', '{}');
insert into public.event_roles (event_id, user_id, role)
values ('fd000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'owner');
insert into public.ticket_types (id, event_id, name, kind, people_per_unit, max_per_order, sector)
values ('fd000000-0000-4000-8000-000000000011', 'fd000000-0000-4000-8000-000000000001', 'MESA 1', 'mesa', 8, 1, 'vip'),
       ('fd000000-0000-4000-8000-000000000012', 'fd000000-0000-4000-8000-000000000001', 'General', 'general', 1, 4, 'comun'),
       ('fd000000-0000-4000-8000-000000000013', 'fd000000-0000-4000-8000-000000000002', 'MESA X', 'mesa', 8, 1, 'vip');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);

-- Formato completo: imagen de la web, proporción, una mesa vendible y una que solo se dibuja (sin entrada).
select public.patch_event_settings('fd000000-0000-4000-8000-000000000001', '{"venue_plan":{"layout":"image","image":"/brand/mapa-vinicius.jpg","ratio":0.473,
  "tables":[{"id":"a","n":"1","x":12.3,"y":33,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"fd000000-0000-4000-8000-000000000011"},
            {"id":"b","n":"DJ","x":50,"y":10,"w":8,"h":8,"shape":"round"}]}}');
do $$ declare p jsonb := (select settings->'venue_plan' from public.events where id = 'fd000000-0000-4000-8000-000000000001');
begin
  if jsonb_array_length(p->'tables') <> 2 or p->>'ratio' <> '0.473' or p->'tables'->0->>'ticketTypeId' <> 'fd000000-0000-4000-8000-000000000011'
     or p->'tables'->1->>'shape' <> 'round' or p->'tables'->1 ? 'ticketTypeId' then
    raise exception 'No se guardó el plano tal cual: %', p; end if;
end $$;
-- Formato viejo (solo entrada y posición) y una imagen subida: siguen valiendo.
select public.patch_event_settings('fd000000-0000-4000-8000-000000000001', '{"venue_plan":{"layout":"image","image":"https://x.supabase.co/a.webp",
  "tables":[{"ticketTypeId":"fd000000-0000-4000-8000-000000000011","x":0,"y":100}]}}');
do $$ begin
  if (select settings->'venue_plan'->'tables'->0->>'y' from public.events where id = 'fd000000-0000-4000-8000-000000000001') <> '100' then
    raise exception 'No se guardó el formato viejo'; end if;
end $$;
-- Quitar el plano.
select public.patch_event_settings('fd000000-0000-4000-8000-000000000001', '{"venue_plan":null}');

do $$
declare
  bad jsonb;
  ok_tables jsonb := '[{"id":"a","n":"1","x":10,"y":10}]';
begin
  if (select settings->'venue_plan' from public.events where id = 'fd000000-0000-4000-8000-000000000001') <> 'null'::jsonb then
    raise exception 'No se quitó el plano'; end if;
  foreach bad in array array[
    '{"layout":"legacy_vinicius"}',
    '{"layout":"image","image":"http://inseguro.com/a.png"}',
    '{"layout":"image","image":"/brand/../secreto"}',
    '{"layout":"image","image":"/brand/.."}',
    '{"layout":"image","image":"javascript:alert(1)"}',
    '{"layout":"image","image":"/brand/a.jpg","ratio":"ancho"}',
    '{"layout":"image","image":"/brand/a.jpg","ratio":50}',
    '{"layout":"image","image":"/brand/a.jpg","tables":{}}',
    '{"layout":"image","image":"/brand/a.jpg","tables":["mesa"]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":"diez","y":10}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":101,"y":10}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"y":10}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":10,"y":10,"w":1}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":10,"y":10,"h":"alto"}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":10,"y":10,"shape":"estrella"}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":10,"y":10,"n":"UN NOMBRE MUY LARGO"}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":10,"y":10,"id":""}]}',
    -- La entrada no es una mesa, o es de otra fecha.
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":10,"y":10,"ticketTypeId":"fd000000-0000-4000-8000-000000000012"}]}',
    '{"layout":"image","image":"/brand/a.jpg","tables":[{"x":10,"y":10,"ticketTypeId":"fd000000-0000-4000-8000-000000000013"}]}',
    '"plano"'
  ]::jsonb[] loop
    begin
      perform public.patch_event_settings('fd000000-0000-4000-8000-000000000001', jsonb_build_object('venue_plan', bad));
      raise exception 'Se aceptó un plano inválido: %', bad;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  -- Más de 120 mesas: no.
  begin
    perform public.patch_event_settings('fd000000-0000-4000-8000-000000000001', jsonb_build_object('venue_plan',
      jsonb_build_object('layout', 'image', 'image', '/brand/a.jpg', 'tables',
        (select jsonb_agg(jsonb_build_object('x', 1, 'y', 1)) from generate_series(1, 121)))));
    raise exception 'Se aceptaron más de 120 mesas';
  exception when invalid_parameter_value then null;
  end;
  -- Datos de más que hacen pesada la portada: no.
  begin
    perform public.patch_event_settings('fd000000-0000-4000-8000-000000000001', jsonb_build_object('venue_plan',
      jsonb_build_object('layout', 'image', 'image', '/brand/a.jpg', 'relleno', repeat('x', 70000))));
    raise exception 'Se aceptó un plano gigante';
  exception when invalid_parameter_value then null;
  end;
  -- Un plano válido sigue pasando (las pruebas de arriba no fallan por otra cosa).
  perform public.patch_event_settings('fd000000-0000-4000-8000-000000000001',
    jsonb_build_object('venue_plan', jsonb_build_object('layout', 'image', 'image', '/brand/a.jpg', 'tables', ok_tables)));
end $$;

-- Otra persona (no dueña de la fecha) no puede cambiar el plano.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
do $$ begin
  begin
    perform public.patch_event_settings('fd000000-0000-4000-8000-000000000001', '{"venue_plan":null}');
    raise exception 'Se cambió el plano sin ser dueño';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
