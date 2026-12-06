-- Plan de escalado F5.4 (Carta de la barra): el crédito de barra y lo vendido por producto los suma la base en vez de
-- la pantalla con "toda la base". Mismas cuentas que hacía la pantalla antes (src/components/panel/sections/Barra.tsx):
--   billeteras vigentes = las de la fecha salvo las de entradas anuladas (quedan en 0 pero con su crédito inicial);
--   vendido = suma del crédito inicial; consumido = inicial − saldo; unidades = ventas de barra no anuladas.
-- Corre con los permisos de quien llama (security invoker): suma solo lo que RLS ya le deja ver. No abre accesos.
-- Devuelve {"wallets": n, "sold": $, "used": $, "units": {"<producto>": cantidad}, "at": ...}.
-- Volver atrás: drop function if exists public.bar_stats(uuid);

create or replace function public.bar_stats(p_event uuid) returns jsonb
language plpgsql stable security invoker
set search_path = public, pg_temp
as $$
declare
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para ver la barra.' using errcode = '42501';
  end if;
  with live as (
    select w.initial, w.balance from wallets w
     where w.event_id = p_event
       and not exists (select 1 from tickets t where t.wallet_id = w.id and t.status = 'anulada')
  ), units as (
    select it->>'product_id' as product_id,
           sum(case when it->>'quantity' ~ '^[0-9]{1,9}$' then (it->>'quantity')::bigint else 0 end) as qty
      from bar_sales s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.items) = 'array' then s.items else '[]'::jsonb end) it
     where s.event_id = p_event and s.voided_at is null
     group by 1
  )
  select jsonb_build_object(
    'wallets', (select count(*) from live),
    'sold', (select coalesce(sum(initial::bigint), 0) from live),
    'used', (select coalesce(sum(initial::bigint - balance), 0) from live),
    'units', (select coalesce(jsonb_object_agg(product_id, qty), '{}'::jsonb) from units where product_id is not null),
    'at', now())
  into v_out;
  return v_out;
end $$;

revoke all on function public.bar_stats(uuid) from public, anon;
grant execute on function public.bar_stats(uuid) to authenticated;
