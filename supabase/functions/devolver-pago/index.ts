/**
 * devolver-pago: el dueño devuelve un pago desde el panel.
 *  1. Verifica la sesión y reserva la compra contra nuevos consumos de barra.
 *  2. Pide la devolución total a Mercado Pago (idempotente: repetir no devuelve dos veces).
 *  3. mark_order_refunded: anula las entradas, libera el cupo y anota quién lo hizo (la fila de `refunds` se crea sola).
 *  4. refund_mp_detail: guarda el número y estado de la devolución que contestó MP (plan de escalado F3.3).
 */
import { UUID_RE } from '../_shared/mp.ts';
import { MFA_REQUIRED, ownerMfaOk } from '../_shared/mfa.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://malacostumbrefest.com.ar').replace(/\/$/, '');
// Dominio propio (con y sin www) y la dirección anterior de Cloudflare: todos válidos.
const KNOWN = ['https://malacostumbrefest.com.ar', 'https://www.malacostumbrefest.com.ar', 'https://malacostumbrefestweb.arlmp135.workers.dev'];
const ALLOWED = new Set([SITE_URL, ...KNOWN, 'http://localhost:4321', 'http://127.0.0.1:4321', ...(Deno.env.get('EXTRA_ORIGINS') || '').split(',').filter(Boolean)]);

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED.has(origin) ? origin : SITE_URL,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Vary': 'Origin',
  };
}
const json = (data: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });

/** Si la base tarda o se corta devuelve ok: false (nunca tira error): cada paso decide qué decir según si la plata ya se devolvió. */
async function rpc(fn: string, body: unknown): Promise<{ ok: boolean; data: unknown }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  const data = res ? await res.json().catch(() => null) : null;
  return { ok: !!res?.ok, data };
}

async function handle(req: Request, origin: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, origin);
  const accessToken = Deno.env.get('MP_ACCESS_TOKEN');
  if (!accessToken) return json({ error: 'Mercado Pago todavía no está conectado.' }, 503, origin);

  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const who = jwt ? await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(10000) }) : null;
  if (!who?.ok) return json({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401, origin);
  const user = await who.json() as { id: string };
  if (!await ownerMfaOk(SUPABASE_URL, SERVICE_KEY, user.id, jwt)) return json({ error: MFA_REQUIRED }, 403, origin);

  let input: { orderId?: string; paymentId?: string };
  try { input = await req.json(); } catch { return json({ error: 'Pedido inválido.' }, 400, origin); }
  if (!input.orderId || !UUID_RE.test(input.orderId)) return json({ error: 'Pedido inválido.' }, 400, origin);

  const info = await rpc('reserve_order_refund', { p_order: input.orderId, p_actor: user.id, p_payment_id: input.paymentId ?? null });
  // Sin respuesta de la base no se sabe si quedó reservada: no es un "no se puede". A Mercado Pago todavía no se le pidió nada.
  if (!info.ok && !info.data) return json({ error: 'El sistema tardó demasiado y no se devolvió plata. Fijate en Ventas cómo quedó la compra antes de reintentar.' }, 503, origin);
  if (!info.ok) return json({ error: (info.data as { message?: string })?.message || 'No se puede devolver.' }, 400, origin);
  const { payment_id: paymentId, reservation_token: reservationToken } = info.data as { payment_id: string; reservation_token: string | null };
  const release = () => reservationToken
    ? rpc('release_order_refund', { p_order: input.orderId, p_payment_id: paymentId, p_token: reservationToken })
    : Promise.resolve({ ok: true, data: true });
  // Fiesta de prueba: el pago fue simulado, así que la devolución también (sin Mercado Pago).
  if (/^PRUEBA-/.test(paymentId ?? '')) {
    const ev = await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${input.orderId}&select=events(is_sandbox)`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }, signal: AbortSignal.timeout(10000) }).then((r) => r.json()).catch(() => null) as { events?: { is_sandbox?: boolean } }[] | null;
    if (!ev?.[0]?.events?.is_sandbox) { await release(); return json({ error: 'El pago no es de Mercado Pago.' }, 400, origin); }
    const done = await rpc('mark_order_refunded', { p_order: input.orderId, p_actor: user.id, p_payment_id: paymentId });
    return done.ok ? json({ ok: true, prueba: true }, 200, origin) : json({ error: (done.data as { message?: string })?.message || 'No se pudo anotar la devolución.' }, 400, origin);
  }
  if (!/^\d+$/.test(paymentId)) {
    await release();
    return json({ error: 'El pago no es de Mercado Pago.' }, 400, origin);
  }

  const mp = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}/refunds`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `devolucion-${paymentId}` },
    body: '{}',
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  // Lo que contestó MP (número y estado de la devolución); si ya estaba devuelto, se anota así.
  let mpRefund: { id: string | null; status: string | null } = { id: null, status: null };
  if (mp?.ok) {
    const r = await mp.clone().json().catch(() => null) as { id?: unknown; status?: unknown } | null;
    mpRefund = { id: r?.id != null ? String(r.id) : null, status: typeof r?.status === 'string' ? r.status : null };
  }
  if (!mp?.ok) {
    // ¿Ya estaba devuelto (por ejemplo, desde la app de Mercado Pago)? Entonces solo falta anotarlo.
    const check = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    const payment = check?.ok ? await check.json() as { status?: string } : null;
    if (payment?.status === 'refunded') mpRefund = { id: null, status: 'ya_devuelto' };
    if (payment?.status !== 'refunded') {
      const detail = mp ? await mp.text().catch(() => '') : 'sin respuesta';
      console.error('devolución rechazada', paymentId, mp?.status, detail);
      // Un timeout, un 5xx o un 409 pueden esconder una devolución aceptada.
      // Solo liberamos cuando MP confirmó que el pago sigue aprobado y rechazó el POST.
      const rejected = mp && mp.status >= 400 && mp.status < 500 && mp.status !== 409 && payment?.status === 'approved';
      const unlocked = rejected ? await release() : null;
      if (reservationToken && (!unlocked?.ok || unlocked.data !== true)) {
        return json({ error: 'No se pudo confirmar el resultado de Mercado Pago. La compra quedó reservada para revisión manual; verificá el pago antes de intentar otra devolución.' }, 502, origin);
      }
      const msg = /insufficient|balance|saldo/i.test(detail)
        ? 'Mercado Pago no tiene saldo disponible para devolver. Esperá a que se acredite o cargá saldo.'
        : 'Mercado Pago no aceptó la devolución. Probá de nuevo en unos minutos o hacela desde la app de Mercado Pago.';
      return json({ error: msg }, 502, origin);
    }
  }

  const done = await rpc('mark_order_refunded', { p_order: input.orderId, p_actor: user.id, p_payment_id: paymentId });
  if (!done.ok) {
    console.error('mark_order_refunded', done.data);
    const reason = (done.data as { message?: string })?.message;
    if (reason?.includes('liquidación ajustada o manual')) {
      return json({ error: `La plata se devolvió, pero ${reason}` }, 409, origin);
    }
    return json({ error: 'La plata se devolvió, pero no se pudo anotar. La compra quedó reservada para revisión manual; verificá el pago de Mercado Pago.' }, 500, origin);
  }
  // Solo es el detalle: si falla, la devolución ya quedó anotada igual.
  const detail = await rpc('refund_mp_detail', { p_order: input.orderId, p_payment_id: paymentId, p_refund_id: mpRefund.id, p_status: mpRefund.status }).catch(() => null);
  if (!detail?.ok) console.error('refund_mp_detail', input.orderId);
  return json({ ok: true }, 200, origin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  // Una consulta que tarda demasiado o se corta: se contesta con un mensaje claro (sin esto el navegador ve "sin conexión").
  try { return await handle(req, origin); }
  catch (e) {
    console.error('devolver-pago: corte', e instanceof Error ? e.name : 'error');
    return json({ error: 'El sistema tardó demasiado. Antes de reintentar, fijate en Ventas si la devolución quedó hecha.' }, 503, origin);
  }
});
