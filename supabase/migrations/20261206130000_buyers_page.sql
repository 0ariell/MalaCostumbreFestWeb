-- Plan de escalado F5.3 (parte 2): Compradores busca en la base en vez de filtrar "toda la base" en la pantalla.
-- Corre con los permisos de quien llama (security invoker): las entradas que devuelve son las que la regla
-- "mis entradas" de `tickets` ya le deja ver (el dueño, las de su fecha). No abre ningún acceso nuevo.
-- Misma búsqueda que la pantalla (src/components/panel/sections/Compradores.tsx): nombre, DNI, mail, número de entrada
-- y de compra; literal (sin comodines), sin distinguir mayúsculas. Más nuevas primero (por la fecha de la compra); hasta `p_limit` (máx. 200).
-- Con cada entrada, el saldo de su billetera de barra (si la ve).
-- Volver atrás: drop function if exists public.buyers_page(uuid, text, integer);

create or replace function public.buyers_page(p_event uuid, p_q text default '', p_limit integer default 80) returns jsonb
language plpgsql stable security invoker
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 80), 1), 200);
  v_q text := lower(trim(coalesce(p_q, '')));
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para ver los compradores.' using errcode = '42501';
  end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');

  with scope as (
    select t.* from tickets t where t.event_id = p_event
  ), hits as (
    -- Las entradas no guardan cuándo se crearon: van por la fecha de su compra (las de compras que no ve, al final).
    select s.*, o.created_at as bought_at from scope s left join orders o on o.id = s.order_id
     where v_q = '' or lower(s.holder_name || ' ' || s.holder_dni || ' ' || coalesce(s.holder_email, '') || ' ' || s.id::text || ' ' || s.order_id::text)
                         like '%' || v_q || '%'
     order by o.created_at desc nulls last, s.id desc
     limit v_limit
  )
  select jsonb_build_object(
    'total', (select count(*) from scope),
    'rows', coalesce((
      select jsonb_agg((to_jsonb(h) - 'bought_at') || jsonb_build_object('wallet_balance', w.balance) order by h.bought_at desc nulls last, h.id desc)
        from hits h left join wallets w on w.id = h.wallet_id), '[]'::jsonb),
    'at', now())
  into v_out;
  return v_out;
end $$;

revoke all on function public.buyers_page(uuid, text, integer) from public, anon;
grant execute on function public.buyers_page(uuid, text, integer) to authenticated;
