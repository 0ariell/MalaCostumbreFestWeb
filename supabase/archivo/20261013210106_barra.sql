-- APLICADA en Supabase el 13/10/2026 (versión 20261013210106) · barra: QR del cliente y cobro sin doble cobro.
-- Barra real (plan 13 · C.4).
-- bar_lookup: la barra escanea el QR de la entrada (rotativo, firmado) y ve el saldo. Vale también
--   para entradas ya usadas (la persona está adentro); no para anuladas.
-- bar_charge (con p_ref): cobra con el saldo y el resto en efectivo o QR de MP. p_ref hace el cobro
--   idempotente: un doble toque o un reintento sin señal no cobra dos veces.

create or replace function private.verify_qr(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare parts text[] := string_to_array(btrim(coalesce(p_token, '')), '.'); v_id uuid; v_win text; v_event uuid; v_key text;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'MC1' then return jsonb_build_object('ok', false, 'reason', 'formato'); end if;
  begin v_id := parts[2]::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'formato'); end;
  v_win := parts[3];
  select t.event_id, private.qr_key(s.secret) into v_event, v_key from tickets t join ticket_secrets s on s.ticket_id = t.id where t.id = v_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if left(encode(extensions.hmac(v_id::text || '.' || v_win, v_key, 'sha256'), 'hex'), 12) <> lower(parts[4]) then
    return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
  end if;
  if v_win <> 'S' and (v_win !~ '^[0-9]+$' or abs(v_win::bigint - floor(extract(epoch from now()) / 30)::bigint) > 1) then
    return jsonb_build_object('ok', false, 'reason', 'vencido');
  end if;
  return jsonb_build_object('ok', true, 'ticket_id', v_id, 'event_id', v_event, 'fijo', v_win = 'S');
end $$;
revoke execute on function private.verify_qr(text) from public, anon, authenticated;

create or replace function public.bar_lookup(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := private.verify_qr(p_token); v_t tickets; v_w wallets; v_type text;
begin
  if not (v->>'ok')::boolean then return v; end if;
  if not private.has_role((v->>'event_id')::uuid, 'barra') and not private.is_owner((v->>'event_id')::uuid) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select * into v_t from tickets where id = (v->>'ticket_id')::uuid;
  if v_t.status = 'anulada' then return jsonb_build_object('ok', false, 'reason', 'anulada', 'name', v_t.holder_name); end if;
  select name into v_type from ticket_types where id = v_t.ticket_type_id;
  select * into v_w from wallets where id = v_t.wallet_id;
  return jsonb_build_object('ok', true, 'ticket_id', v_t.id, 'name', v_t.holder_name, 'type', v_type, 'seat_role', v_t.seat_role,
    'wallet_id', v_w.id, 'balance', v_w.balance, 'initial', v_w.initial);
end $$;
revoke execute on function public.bar_lookup(text) from public, anon;
grant execute on function public.bar_lookup(text) to authenticated;

alter table bar_sales add column if not exists client_ref uuid unique;

create or replace function public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_total int; v_bal int := 0; v_from int := 0; v_sale uuid; v_prev bar_sales;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_prev from bar_sales where client_ref = p_ref;
  if found then
    return jsonb_build_object('sale_id', v_prev.id, 'total', v_prev.total, 'from_wallet', v_prev.from_wallet, 'extra', v_prev.paid_extra,
      'balance', (select balance from wallets where id = v_prev.wallet_id), 'repetido', true);
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or exists (select 1 from jsonb_array_elements(p_items) i where coalesce((i->>'quantity')::int, 0) < 1 or (i->>'quantity')::int > 50) then
    raise exception 'Pedido inválido' using errcode = '22023';
  end if;
  if p_method not in ('efectivo', 'qr_mp') then raise exception 'Medio de pago inválido' using errcode = '22023'; end if;
  select sum(p.price * (i->>'quantity')::int) into v_total
    from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event and p.active;
  if v_total is null or v_total <= 0 or (select count(*) from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event and p.active) <> jsonb_array_length(p_items) then
    raise exception 'Hay un producto que no está en la carta' using errcode = '22023';
  end if;
  if p_wallet is not null then
    select balance into v_bal from wallets where id = p_wallet and event_id = p_event for update;
    if not found then raise exception 'Saldo inexistente' using errcode = '22023'; end if;
    v_from := least(coalesce(v_bal, 0), v_total);
    update wallets set balance = balance - v_from where id = p_wallet;
  end if;
  insert into bar_sales (event_id, station, items, total, from_wallet, wallet_id, paid_extra, extra_method, by, client_ref)
  values (p_event, p_station, p_items, v_total, v_from, p_wallet, v_total - v_from,
          case when v_total > v_from then p_method end, auth.uid(), p_ref)
  returning id into v_sale;
  if v_from > 0 then
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (p_wallet, -v_from, 'consumo', v_sale, auth.uid());
  end if;
  return jsonb_build_object('sale_id', v_sale, 'total', v_total, 'from_wallet', v_from, 'extra', v_total - v_from, 'balance', v_bal - v_from);
end $$;
revoke execute on function public.bar_charge(uuid, uuid, jsonb, text, text, uuid) from public, anon;
grant execute on function public.bar_charge(uuid, uuid, jsonb, text, text, uuid) to authenticated;
