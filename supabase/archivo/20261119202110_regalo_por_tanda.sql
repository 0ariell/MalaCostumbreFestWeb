-- APLICADA en Supabase (versión 20261119202110).
-- Regalar una tanda puntual (pedido del dueño, 19/11/2026): p.ej. Entrada General "PASS" (sin consumo) aunque esa tanda
-- todavía no esté a la venta. benefits.batch_id opcional; si está, el canje usa esa tanda (con lugar) y su consumo.
-- create_benefit_v2 = create_benefit + p_batch (otro nombre para no crear una sobrecarga ambigua).
alter table public.benefits add column if not exists batch_id uuid references public.batches(id);

create or replace function public.create_benefit_v2(p_event uuid, p_title text, p_kind text, p_links int,
  p_ticket_type uuid default null, p_quantity int default 1, p_amount int default null, p_product uuid default null,
  p_pct int default null, p_category text default null, p_note text default null, p_claim_until timestamptz default null,
  p_batch uuid default null)
returns text[] language plpgsql security definer set search_path = public, extensions as $$
declare v_tokens text[]; v_id uuid;
begin
  if p_batch is not null and (p_kind <> 'entrada' or not exists (select 1 from batches where id = p_batch and ticket_type_id = p_ticket_type)) then
    raise exception 'Esa tanda no es de la entrada elegida.' using errcode = '22023'; end if;
  v_tokens := public.create_benefit(p_event, p_title, p_kind, p_links, p_ticket_type, p_quantity, p_amount, p_product, p_pct, p_category, p_note, p_claim_until);
  if p_batch is not null then
    select benefit_id into v_id from benefit_links where token = v_tokens[1];
    update benefits set batch_id = p_batch where id = v_id;
  end if;
  return v_tokens;
end $$;
revoke all on function public.create_benefit_v2(uuid, text, text, int, uuid, int, int, uuid, int, text, text, timestamptz, uuid) from public, anon;
grant execute on function public.create_benefit_v2(uuid, text, text, int, uuid, int, int, uuid, int, text, text, timestamptz, uuid) to authenticated;

create or replace function public.redeem_benefit(p_link uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare v_l benefit_links; v_b benefits; v_p profiles; v_t ticket_types; v_batch batches; v_order uuid; v_ticket tickets; v_w uuid;
begin
  select * into v_l from benefit_links where id = p_link and claimed_by = auth.uid() for update;
  if not found then raise exception 'Este beneficio no es tuyo.' using errcode = '42501'; end if;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.redeemed_at is not null then return jsonb_build_object('ok', true, 'repetido', true, 'order_id', v_l.order_id); end if;
  select * into v_b from benefits where id = v_l.benefit_id;
  select * into v_p from profiles where id = auth.uid();

  if v_b.kind = 'entrada' then
    if regexp_replace(coalesce(v_p.dni, ''), '[^0-9]', '', 'g') !~ '^[0-9]{7,8}$' then
      raise exception 'Completá tu DNI en tu cuenta para sacar la entrada.' using errcode = '22023'; end if;
    select * into v_t from ticket_types where id = v_b.ticket_type_id;
    if v_b.batch_id is not null then
      -- Tanda elegida al regalar: vale aunque todavía no esté a la venta; solo hace falta lugar.
      select * into v_batch from batches where id = v_b.batch_id and sold + reserved + v_b.quantity <= quota for update;
    else
      select * into v_batch from batches where ticket_type_id = v_t.id and sold + reserved + v_b.quantity <= quota order by sort_order limit 1 for update;
    end if;
    if not found then raise exception 'No quedan lugares de % para canjear. Escribinos.', v_t.name using errcode = '22023'; end if;
    v_order := gen_random_uuid();
    insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, fees, total,
                        reserved_until, created_by, short_code, pay_method)
    values (v_order, v_l.event_id, auth.uid(), v_p.name, regexp_replace(v_p.dni, '[^0-9]', '', 'g'), v_p.email, 'online', 'pendiente', 0, 0, 0,
            now() + interval '5 minutes', auth.uid(), private.new_short_code(), 'beneficio');
    update batches set reserved = reserved + v_b.quantity where id = v_batch.id;
    insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values (v_order, v_batch.id, v_t.id, v_b.quantity, 0, 0);
    perform confirm_payment(v_order, 'BENEFICIO-' || v_l.token, true);
    update benefit_links set redeemed_at = now(), order_id = v_order where id = v_l.id;
  elsif v_b.kind = 'saldo' then
    select * into v_ticket from tickets where owner_id = auth.uid() and event_id = v_l.event_id and status = 'valida'
     order by (wallet_id is not null) desc, (pass_id = id) desc limit 1;
    if not found then raise exception 'Primero necesitás una entrada: el saldo se carga en su QR.' using errcode = '22023'; end if;
    v_w := v_ticket.wallet_id;
    if v_w is null then
      insert into wallets (event_id, label, initial, balance) values (v_l.event_id, v_p.name, 0, 0) returning id into v_w;
      update tickets set wallet_id = v_w where pass_id = coalesce(v_ticket.pass_id, v_ticket.id) and wallet_id is null;
    end if;
    update wallets set balance = balance + v_b.amount, initial = initial + v_b.amount where id = v_w;
    insert into wallet_txns (wallet_id, amount, reason, by) values (v_w, v_b.amount, 'ajuste', auth.uid());
    update benefit_links set redeemed_at = now() where id = v_l.id;
  else
    update benefit_links set redeemed_at = now() where id = v_l.id;
  end if;
  perform private.audit(v_l.event_id, 'beneficio.canjear', 'benefit_link', v_l.id::text, jsonb_build_object('tipo', v_b.kind));
  return jsonb_build_object('ok', true, 'kind', v_b.kind, 'order_id', v_order);
end $function$;
