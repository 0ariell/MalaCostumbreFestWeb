-- F6.3: el plano de Vinicius pasa de estar escrito en el código (ViniciusTables, borrado) a ser un dato de su fecha.
-- Mismas mesas y lugares que el plano de antes (1 a 7 sobre /brand/mapa-vinicius.jpg, 757 × 1600), cada una con su
-- entrada "MESA n". Solo cambia el ajuste `venue_plan` de esa fecha y solo si todavía tenía el formato viejo; en una base
-- sin esa fecha (pruebas) no hace nada. No toca ventas, entradas ni personas.
--
-- Volver atrás: update public.events set settings = jsonb_set(settings, '{venue_plan}', '{"layout":"legacy_vinicius"}')
--   where id = '29d20090-8c2b-4d60-8da6-846965cf7531';  (la web nueva ya no dibuja ese formato: queda sin mapa)

update public.events
set settings = jsonb_set(settings, '{venue_plan}', '{"layout":"image","image":"/brand/mapa-vinicius.jpg","ratio":0.473,"tables":[{"id":"v1","n":"1","x":12.3,"y":33.0,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"e4180fa6-e9bb-41ac-8ed1-7d3e64c08e1e"},{"id":"v2","n":"2","x":12.2,"y":39.4,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"a7bf5846-2877-4dca-94e5-98c353e12b76"},{"id":"v3","n":"3","x":12.2,"y":45.1,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"8ba55a42-4366-49b0-aac5-eab873867493"},{"id":"v4","n":"4","x":12.2,"y":51.2,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"35f0a915-558a-4bab-878d-c2cb0dc512e9"},{"id":"v5","n":"5","x":12.2,"y":56.9,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"c10247cc-2517-4ab9-9433-fc19eaae33e0"},{"id":"v6","n":"6","x":27.5,"y":39.8,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"8343d49e-a29c-426f-b572-7e16b689f982"},{"id":"v7","n":"7","x":27.5,"y":52.0,"w":10.6,"h":4.8,"shape":"rect","ticketTypeId":"e268fe70-6b58-417a-b1eb-91562a02a196"}]}'::jsonb)
where id = '29d20090-8c2b-4d60-8da6-846965cf7531'
  and settings->'venue_plan' = '{"layout":"legacy_vinicius"}'::jsonb;
