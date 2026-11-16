/**
 * mp-webhook: Mercado Pago avisa acá cada novedad de un pago.
 *  1. Verifica la firma (x-signature) con la clave secreta del webhook: si no es de MP, 401.
 *     Si todavía no se cargó la clave, igual es seguro: el paso 2 nunca confía en el aviso.
 *  2. No confía en el aviso: consulta el pago a la API de MP con el Access Token.
 *  3. confirm_mp_payment en la base: verifica monto y moneda, es idempotente
 *     (un aviso repetido no duplica entradas) y emite las entradas.
 */
import { UUID_RE, signatureFailure } from '../_shared/mp.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const accessToken = Deno.env.get('MP_ACCESS_TOKEN');
  const secret = Deno.env.get('MP_WEBHOOK_SECRET');
  if (!accessToken) return json({ error: 'Pagos no configurados.' }, 503);

  const url = new URL(req.url);
  const raw = await req.text();
  if (raw.length > 32_768) return json({ error: 'Demasiado grande.' }, 413);
  let body: { type?: string; action?: string; data?: { id?: string | number } } = {};
  try { body = JSON.parse(raw || '{}'); } catch { /* algunos avisos vienen solo por query */ }
  const type = url.searchParams.get('type') || body.type || url.searchParams.get('topic');
  const dataId = url.searchParams.get('data.id') || (body.data?.id != null ? String(body.data.id) : null);

  if (secret) {
    const reason = await signatureFailure({ xSignature: req.headers.get('x-signature'), xRequestId: req.headers.get('x-request-id'), dataId, secret });
    if (reason) {
      console.warn('mp_webhook_rechazado', JSON.stringify({ reason, hasRequestId: !!req.headers.get('x-request-id'), hasDataId: !!dataId }));
      return json({ error: 'Firma inválida.' }, 401);
    }
  }
  if (type !== 'payment' || !dataId || !/^\d+$/.test(dataId)) return json({ ok: true, ignorado: type });

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
    headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!res) return json({ error: 'MP no respondió.' }, 502);           // MP reintenta
  if (res.status === 404) return json({ ok: true, ignorado: 'pago inexistente (aviso de prueba)' });
  if (!res.ok) return json({ error: 'No se pudo consultar el pago.' }, 502);
  const payment = await res.json() as { id: number; status: string; external_reference?: string; transaction_amount: number; currency_id: string };
  if (!payment.external_reference || !UUID_RE.test(payment.external_reference)) return json({ ok: true, ignorado: 'pago de otra venta' });

  const confirm = await fetch(`${SUPABASE_URL}/rest/v1/rpc/confirm_mp_payment`, {
    method: 'POST',
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_order: payment.external_reference, p_payment_id: String(payment.id), p_status: payment.status, p_amount: payment.transaction_amount, p_currency: payment.currency_id }),
  });
  if (!confirm.ok) {
    console.error('confirm_mp_payment', confirm.status, await confirm.text().catch(() => ''));
    return json({ error: 'No se pudo registrar el pago.' }, 500);      // MP reintenta
  }
  const result = await confirm.json();
  console.log('pago', payment.id, payment.status, '→', result);
  return json({ ok: true, resultado: result });
});
