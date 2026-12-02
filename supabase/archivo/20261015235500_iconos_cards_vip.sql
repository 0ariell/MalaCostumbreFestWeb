-- Ícono decorativo configurable para las cards de mesas y vouchers VIP.
alter table public.ticket_types
  add column if not exists card_icon text;

comment on column public.ticket_types.card_icon is
  'Identificador del ícono decorativo de la card VIP. NULL = sin ícono.';

-- Primera selección para el catálogo actual. Después se administra desde el panel.
update public.ticket_types
set card_icon = case upper(btrim(name))
  when 'VOUCHER VIP' then 'crown'
  when 'LA MALA' then 'star'
  when 'RAKATA' then 'disco'
  when 'GASOLINA' then 'fuel'
  when 'ROMPE' then 'broken-heart'
  when 'REPLAY' then 'replay'
  when 'PERREO' then 'flame'
  when 'SAFAERA' then 'lightning'
  else card_icon
end
where event_id = 'd7138412-78d0-4091-831a-7864c674dc00'
  and upper(btrim(name)) in ('VOUCHER VIP', 'LA MALA', 'RAKATA', 'GASOLINA', 'ROMPE', 'REPLAY', 'PERREO', 'SAFAERA');
