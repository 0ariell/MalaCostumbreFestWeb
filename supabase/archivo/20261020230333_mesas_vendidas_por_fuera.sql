-- APLICADA en Supabase (versión 20261020230333).
-- Mesas vendidas por fuera de la web (en mano, por WhatsApp, por transferencia directa).
--
-- El dueño marca la mesa y desde ese momento:
--  · en la web y en el mapa figura "Vendida" (como una mesa vendida por la web);
--  · nadie la puede comprar, ni con el carrito armado de antes (lo frena la base, no solo la pantalla).
-- Se puede desmarcar y vuelve a la venta. No toca cupos, ventas ni plata: es solo una marca.
-- Si a esa mesa hay que darle sus QR, se le regala por Beneficios (eso sí se permite).

alter table public.ticket_types add column sold_outside boolean not null default false;

-- La base no deja comprar una mesa vendida por fuera. Solo pasa lo que regala el dueño (Beneficios).
create function private.block_sold_outside() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from ticket_types where id = new.ticket_type_id and sold_outside)
     and coalesce((select pay_method from orders where id = new.order_id), '') <> 'beneficio' then
    raise exception 'Esa mesa ya está vendida.' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.block_sold_outside() from public, anon, authenticated;
create trigger order_items_sold_outside before insert on public.order_items
  for each row execute function private.block_sold_outside();

-- Marcar o desmarcar (solo dueños, solo mesas). La nota (por ejemplo, a quién se la vendieron) queda en la auditoría,
-- no en la mesa: la tabla de entradas es pública y no debe mostrar nombres.
create function public.set_sold_outside(p_type uuid, p_on boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_t ticket_types;
begin
  select * into v_t from ticket_types where id = p_type for update;
  if not found then raise exception 'No existe esa mesa.' using errcode = '22023'; end if;
  if auth.uid() is null or not private.is_owner(v_t.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_t.kind::text <> 'mesa' then raise exception 'Solo las mesas se pueden marcar como vendidas por fuera.' using errcode = '22023'; end if;
  if p_on and exists (select 1 from order_items i join orders o on o.id = i.order_id
                       where i.ticket_type_id = p_type and o.status in ('pendiente', 'pagada') and coalesce(o.pay_method, '') <> 'beneficio') then
    raise exception 'Esa mesa ya tiene una compra en la web: no hace falta marcarla.' using errcode = '22023';
  end if;
  if v_t.sold_outside = p_on then return; end if;
  update ticket_types set sold_outside = p_on where id = p_type;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_t.event_id, auth.uid(), case when p_on then 'mesa.vendida_por_fuera' else 'mesa.a_la_venta' end, 'ticket_types', p_type::text,
          jsonb_build_object('mesa', v_t.name, 'nota', nullif(btrim(coalesce(p_note, '')), '')));
end $$;
revoke all on function public.set_sold_outside(uuid, boolean, text) from public, anon;
grant execute on function public.set_sold_outside(uuid, boolean, text) to authenticated;
