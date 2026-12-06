-- Plan de escalado F5.4 (Precios y entradas): lo cobrado por tanda lo suma la base en vez de la pantalla con "toda la base".
-- Misma cuenta que hacía la pantalla antes (src/components/panel/sections/Entradas.tsx): compras pagadas,
-- cantidad × precio unitario de cada renglón (sin cargo de servicio; regalos y premios valen 0).
-- Corre con los permisos de quien llama (security invoker): suma solo las compras que RLS ya le deja ver.
-- No abre ningún acceso nuevo. Devuelve {"<id de tanda>": cobrado, ...}.
-- Volver atrás: drop function if exists public.batch_collected(uuid);

create or replace function public.batch_collected(p_event uuid) returns jsonb
language plpgsql stable security invoker
set search_path = public, pg_temp
as $$
declare
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para ver lo cobrado.' using errcode = '42501';
  end if;
  select coalesce(jsonb_object_agg(s.batch_id, s.collected), '{}'::jsonb) into v_out
    from (select i.batch_id, sum(i.quantity::bigint * i.unit_price) as collected
            from order_items i join orders o on o.id = i.order_id
           where o.event_id = p_event and o.status = 'pagada'
           group by i.batch_id) s;
  return v_out;
end $$;

revoke all on function public.batch_collected(uuid) from public, anon;
grant execute on function public.batch_collected(uuid) to authenticated;
