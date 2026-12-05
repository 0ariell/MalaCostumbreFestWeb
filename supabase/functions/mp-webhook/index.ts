/**
 * mp-webhook: Mercado Pago avisa acá cada novedad de un pago.
 *  0. Guarda el aviso primero (webhook_event_begin, plan de escalado F3.2). Si ya se procesó (MP reintenta el mismo
 *     aviso), contesta "ok" y no hace nada más. Si no se pudo guardar, sigue igual (confirmar es idempotente).
 *  1. Verifica la firma (x-signature) con la clave secreta del webhook: si no es de MP, 401 (el aviso queda guardado
 *     como "firma inválida", con el motivo, para diagnosticar la clave).
 *     Si todavía no se cargó la clave, igual es seguro: el paso 2 nunca confía en el aviso.
 *  2. No confía en el aviso: consulta el pago a la API de MP con el Access Token.
 *  3. confirm_mp_payment en la base: verifica monto y moneda, es idempotente
 *     (un aviso repetido no duplica entradas) y emite las entradas.
 *  4. Cierra el aviso con su resultado (webhook_event_finish): procesado, ignorado o error.
 */
import { UUID_RE, signatureFailure, webhookEventKey } from '../_shared/mp.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const service = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };

async function rpc(fn: string, args: Record<string, unknown>, timeoutMs = 10000): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: service, body: JSON.stringify(args), signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
  if (!res) return { ok: false, status: 0, data: null };
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const accessToken = Deno.env.get('MP_ACCESS_TOKEN');
  const secret = Deno.env.get('MP_WEBHOOK_SECRET');
  if (!accessToken) return json({ error: 'Pagos no configurados.' }, 503);

  const url = new URL(req.url);
  const raw = await req.text();
  if (raw.length > 32_768) return json({ error: 'Demasiado grande.' }, 413);
  let body: { id?: unknown; type?: string; action?: string; data?: { id?: string | number } } = {};
  try { body = JSON.parse(raw || '{}'); } catch { /* algunos avisos vienen solo por query */ }
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  const type = url.searchParams.get('type') || body.type || url.searchParams.get('topic');
  const dataId = url.searchParams.get('data.id') || (body.data?.id != null ? String(body.data.id) : null);
  const requestId = req.headers.get('x-request-id');

  // La firma se calcula antes de guardar, para anotar el aviso con su resultado (sin claves ni hashes).
  const reason = secret ? await signatureFailure({ xSignature: req.headers.get('x-signature'), xRequestId: requestId, dataId, secret }) : null;
  const begun = await rpc('webhook_event_begin', {
    // Sin clave configurada no se deduplica: el cuerpo no está verificado y alguien podría ocupar la clave de un aviso real.
    p_source: 'mp', p_key: secret && !reason ? webhookEventKey(body, requestId, dataId) : null, p_topic: type, p_action: typeof body.action === 'string' ? body.action : null,
    // Con firma inválida no se guarda el cuerpo (cualquiera puede mandar uno): alcanza con el motivo y el id del pago.
    p_data_id: dataId, p_body: reason ? {} : { body, query: Object.fromEntries(url.searchParams) },
    p_signature: !secret ? 'sin_clave' : reason ? 'invalida' : 'ok', p_note: reason,
  });
  const got = begun.data as { id?: unknown; repetido?: unknown } | null;
  const event = begun.ok && typeof got?.id === 'number' ? { id: got.id, repetido: got.repetido === true } : null;
  if (reason) {
    console.warn('mp_webhook_rechazado', JSON.stringify({ reason, hasRequestId: !!requestId, hasDataId: !!dataId }));
    return json({ error: 'Firma inválida.' }, 401);
  }
  // Si no se pudo guardar, se procesa igual (sin deduplicar ni cerrar): confirmar es idempotente y un registro técnico
  // caído no puede frenar los pagos.
  if (!event) console.error('webhook_event_begin', begun.status);
  if (event?.repetido) return json({ ok: true, repetido: true });

  /** Cierra el aviso y contesta. Un error (5xx) hace que MP reintente: el próximo intento lo vuelve a procesar. */
  const done = async (status: 'procesado' | 'ignorado' | 'error', http: number, out: Record<string, unknown>, error?: string) => {
    if (event) {
      const fin = await rpc('webhook_event_finish', { p_id: event.id, p_status: status, p_result: out, p_error: error ?? null });
      if (!fin.ok) console.error('webhook_event_finish', fin.status);
    }
    return json(out, http);
  };

  if (type !== 'payment' || !dataId || !/^\d+$/.test(dataId)) return done('ignorado', 200, { ok: true, ignorado: type ?? 'sin tipo' });

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
    headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!res) return done('error', 502, { error: 'MP no respondió.' }, 'mp_sin_respuesta');
  if (res.status === 404) return done('ignorado', 200, { ok: true, ignorado: 'pago inexistente (aviso de prueba)' });
  if (!res.ok) return done('error', 502, { error: 'No se pudo consultar el pago.' }, `mp_${res.status}`);
  const payment = await res.json() as { id: number; status: string; external_reference?: string; transaction_amount: number; currency_id: string };
  if (!payment.external_reference || !UUID_RE.test(payment.external_reference)) return done('ignorado', 200, { ok: true, ignorado: 'pago de otra venta' });

  const confirm = await rpc('confirm_mp_payment', {
    p_order: payment.external_reference, p_payment_id: String(payment.id), p_status: payment.status, p_amount: payment.transaction_amount, p_currency: payment.currency_id,
  }, 25000);
  if (!confirm.ok) {
    console.error('confirm_mp_payment', confirm.status, JSON.stringify(confirm.data ?? '').slice(0, 300));
    return done('error', 500, { error: 'No se pudo registrar el pago.' }, `confirm_${confirm.status}`);
  }
  console.log('pago', payment.id, payment.status, '→', confirm.data);
  return done('procesado', 200, { ok: true, resultado: confirm.data });
});
