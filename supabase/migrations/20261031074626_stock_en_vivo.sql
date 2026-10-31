-- APLICADA en Supabase (versión 20261031074626).
-- Stock en vivo para la barra: cuántas quedan de cada producto que se cuenta, para que el que cobra vea
-- "quedan 3" o "agotado" sin tener que contar. Es lo contado al abrir + lo que entró − rotas/regaladas − lo vendido.
-- Solo productos con conteo de apertura y sin conteo de cierre (la noche en curso). Lo ve el equipo de barra y los dueños.
-- Solo lectura. Sin borrados.
create function public.bar_stock_left(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not (private.is_owner(p_event) or private.has_role(p_event, 'barra')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r->>'id', 'quedan', (r->>'deberia')::int,
             'base', (r->>'apertura')::int + coalesce((r->>'reposiciones')::int, 0)))
      from jsonb_array_elements(private.bar_stock_rows(p_event)) r
     where r->>'apertura' is not null and r->>'cierre' is null
  ), '[]'::jsonb);
end $$;
revoke all on function public.bar_stock_left(uuid) from public, anon;
grant execute on function public.bar_stock_left(uuid) to authenticated;
