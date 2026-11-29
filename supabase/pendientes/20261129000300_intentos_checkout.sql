create table private.checkout_attempts (
  buyer_id uuid not null,
  attempt_id uuid not null,
  request_hash text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (buyer_id, attempt_id)
);
alter table private.checkout_attempts enable row level security;

-- La reserva y el resultado inicial se confirman juntos. Dos envíos del mismo
-- comprador y clave esperan el mismo bloqueo antes de crear o leer la orden.
create function public.start_checkout_attempt(p_user uuid, p_attempt uuid, p_request jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  existing private.checkout_attempts;
  fingerprint text := encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex');
  order_id uuid;
  order_row public.orders;
  init_result jsonb;
begin
  if p_user is null or p_attempt is null or jsonb_typeof(p_request) is distinct from 'object' then
    raise exception 'Intento de compra inválido.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('checkout:' || p_user || ':' || p_attempt, 0));
  select * into existing from private.checkout_attempts
    where buyer_id = p_user and attempt_id = p_attempt;
  if found then
    if existing.request_hash <> fingerprint then
      raise exception 'El carrito cambió. Iniciá un nuevo pedido.' using errcode = '22023';
    end if;
    return existing.result;
  end if;

  if p_request->>'sales_link_token' is not null then
    order_id := public.create_sales_link_order_for(p_user, (p_request->>'sales_link_token')::uuid, p_request->'buyer');
  else
    order_id := public.create_order_for(p_user, (p_request->>'event_id')::uuid, p_request->'items',
      p_request->'buyer', p_request->>'promoter_code', p_request->>'coupon');
  end if;
  select * into strict order_row from public.orders where id = order_id;
  if p_request->>'expected_total' is not null
      and order_row.total <> (p_request->>'expected_total')::numeric then
    raise exception 'Cambió el total. Revisá el carrito y volvé a intentar.' using errcode = '22023';
  end if;
  init_result := jsonb_build_object('orderId', order_id);

  if order_row.total = 0 and order_row.pay_method = 'gratis' then
    perform public.confirm_free_order(order_id);
    init_result := init_result || jsonb_build_object('free', true, 'total', 0);
  elsif p_request->>'method' = 'transferencia' then
    init_result := init_result || jsonb_build_object('transfer', public.set_order_transfer(order_id), 'total', order_row.total);
  end if;

  insert into private.checkout_attempts (buyer_id, attempt_id, request_hash, result)
    values (p_user, p_attempt, fingerprint, init_result);
  return init_result;
end $$;

revoke all on function public.start_checkout_attempt(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.start_checkout_attempt(uuid, uuid, jsonb) to service_role;
grant usage on schema private to service_role;
grant select, insert on private.checkout_attempts to service_role;
