-- APLICADA en Supabase (versión 20261103043145).
-- Transferencias que entran a la cuenta de Mercado Pago: se guarda el detalle completo que manda Mercado Pago
-- (quién pagó, CUIT/DNI, nombre, datos del banco), para poder reconocer de quién es cada transferencia sin motivo.
-- Solo para transferencias; lo ven solo los dueños (misma regla de lectura de mp_payments). Solo agrega.
alter table public.mp_payments add column if not exists detail jsonb;

create or replace function public.recon_ingest(p_event uuid, p_payments jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v jsonb; n int := 0;
begin
  if jsonb_typeof(p_payments) <> 'array' then return 0; end if;
  for v in select value from jsonb_array_elements(p_payments) loop
    insert into mp_payments (id, event_id, status, status_detail, amount, net, fee, refunded, operation_type, payment_type, payment_method,
      external_reference, description, payer_name, payer_email, date_created, date_approved, detail)
    values (v->>'id', p_event, coalesce(v->>'status', 'unknown'), v->>'status_detail', coalesce((v->>'amount')::numeric, 0), (v->>'net')::numeric,
      coalesce((v->>'fee')::numeric, 0), coalesce((v->>'refunded')::numeric, 0), v->>'operation_type', v->>'payment_type', v->>'payment_method',
      nullif(v->>'external_reference', ''), left(v->>'description', 200), left(v->>'payer_name', 120), left(v->>'payer_email', 160),
      (v->>'date_created')::timestamptz, (v->>'date_approved')::timestamptz, case when jsonb_typeof(v->'detail') = 'object' then v->'detail' end)
    on conflict (id) do update set status = excluded.status, status_detail = excluded.status_detail, amount = excluded.amount, net = excluded.net,
      fee = excluded.fee, refunded = excluded.refunded, operation_type = excluded.operation_type, payment_type = excluded.payment_type,
      payment_method = excluded.payment_method, external_reference = excluded.external_reference, description = excluded.description,
      payer_name = coalesce(excluded.payer_name, mp_payments.payer_name), payer_email = coalesce(excluded.payer_email, mp_payments.payer_email),
      date_created = excluded.date_created, date_approved = excluded.date_approved, fetched_at = now(),
      detail = coalesce(excluded.detail, mp_payments.detail);
    n := n + 1;
  end loop;
  return n;
end $function$;
