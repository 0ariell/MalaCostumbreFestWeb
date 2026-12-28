/**
 * crear-pago: la única puerta para comprar online.
 *  1. Verifica la sesión del comprador con Supabase Auth.
 *  2. Crea la orden en la base (create_order_for: precios, cupos y aforo salen de la base).
 *  3. Según el medio (plan 14):
 *     - gratis (total 0): se confirma en el momento y se emiten las entradas;
 *     - transferencia: queda reservada (2 horas por defecto) y devuelve alias, monto y código;
 *     - Mercado Pago: arma el pago por el total exacto y devuelve el link.
 * Un reintento con la misma clave recupera la reserva hasta su vencimiento.
 */
import { buildPreference, orderItems, UUID_RE, type CheckoutItem } from '../_shared/mp.ts';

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

const SLOW = 'El sistema tardó demasiado. Probá de nuevo: si tu reserva ya se hizo, la recuperamos.';

/** Pide el link de pago. Si Mercado Pago no contesta o falla, prueba una vez más: con la misma clave no se duplica. */
async function createPreference(token: string, orderId: string, body: string): Promise<Response | null> {
  const ask = (ms: number) => fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': orderId },
    body,
    signal: AbortSignal.timeout(ms),
  }).catch(() => null);
  const first = await ask(10000);
  if (first && first.status < 500 && first.status !== 429) return first;
  console.error('preferencia: segundo intento', first?.status ?? 'sin respuesta');
  await first?.body?.cancel();
  await new Promise((r) => setTimeout(r, 400));
  return await ask(8000);
}

/** Termina un trabajo después de contestar (Supabase lo mantiene vivo con EdgeRuntime.waitUntil). */
function later(work: Promise<unknown>): Promise<unknown> | void {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  if (!runtime?.waitUntil) return work;
  runtime.waitUntil(work);
}

async function db(path: string, body?: unknown, timeoutMs = 10000) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

async function handle(req: Request, origin: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, origin);

  // 1. Sesión
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'Tenés que iniciar sesión para comprar.' }, 401, origin);
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(10000) });
  if (who.status >= 500) return json({ error: SLOW }, 503, origin);
  if (!who.ok) return json({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401, origin);
  const user = await who.json() as { id: string };

  // 2. Orden
  let input: { attemptId?: string; expectedTotal?: number; eventId?: string; items?: CheckoutItem[]; buyer?: { name: string; dni: string; email: string }; promoterCode?: string; coupon?: string; method?: 'mp' | 'transferencia'; vibe?: 'cornudo' | 'infiel'; salesLinkToken?: string };
  try { input = await req.json(); } catch { return json({ error: 'Pedido inválido.' }, 400, origin); }
  if (!input.eventId || !UUID_RE.test(input.eventId) || !Array.isArray(input.items) || !input.buyer) return json({ error: 'Pedido inválido.' }, 400, origin);
  if (input.attemptId && !UUID_RE.test(input.attemptId)) return json({ error: 'Intento de compra inválido.' }, 400, origin);
  if (input.salesLinkToken && !UUID_RE.test(input.salesLinkToken)) return json({ error: 'Link de reserva inválido.' },400,origin);
  const buyer = { name: input.buyer.name, dni: input.buyer.dni, email: input.buyer.email, vibe: input.vibe === 'cornudo' || input.vibe === 'infiel' ? input.vibe : null };
  const created = await db('rpc/start_checkout_attempt', {
    p_user: user.id,
    p_attempt: input.attemptId || crypto.randomUUID(),
    p_request: {
      event_id: input.eventId,
      expected_total: input.expectedTotal ?? null,
      items: orderItems(input.items),
      buyer,
      promoter_code: input.promoterCode || null,
      coupon: input.coupon || null,
      method: input.method === 'transferencia' ? 'transferencia' : 'mp',
      sales_link_token: input.salesLinkToken || null,
    },
  }, 15000);
  if (!created.ok) {
    // Se reenvía el código estable del error (MC###, docs/errores.md) para que la web decida sin leer el texto.
    const d = created.data as { message?: string; code?: string };
    return json({ error: d?.message || 'No se pudo crear la compra.', code: typeof d?.code === 'string' && /^MC\d{3}$/.test(d.code) ? d.code : undefined }, 400, origin);
  }
  const result = created.data as { orderId: string; free?: boolean; transfer?: unknown };
  const orderId = result.orderId;
  const order = await db(`orders?id=eq.${orderId}&select=id,total,status,short_code,reserved_until,buyer_email,buyer_name,events(is_sandbox),order_items(quantity,ticket_types(name,sector))`);
  const o = (order.data as any[])?.[0];
  if (!o) return json({ error: 'No se pudo leer la compra.' }, 500, origin);
  if (result.free && o.status === 'pagada') return json(result, 200, origin);
  if (o.status === 'pagada') {
    const target = origin && ALLOWED.has(origin) ? origin : SITE_URL;
    return json({ orderId, initPoint: `${target}/checkout?orden=${orderId}` }, 200, origin);
  }
  if (o.status !== 'pendiente' || !o.reserved_until || Date.parse(o.reserved_until) <= Date.now()) {
    return json({ error: 'La reserva venció. Volvé a intentar para crear una nueva.', expired: true }, 409, origin);
  }
  if (result.transfer) return json(result, 200, origin);

  // Fiesta de prueba: Mercado Pago se simula en la web (nunca un pago real).
  if (o.events?.is_sandbox) {
    const base = origin && ALLOWED.has(origin) ? origin : SITE_URL;
    return json({ orderId, initPoint: `${base}/prueba/pagar?orden=${orderId}`, total: o.total, reservedUntil: o.reserved_until, sandbox: true }, 200, origin);
  }

  const accessToken = Deno.env.get('MP_ACCESS_TOKEN');
  if (!accessToken) return json({ error: 'El pago con Mercado Pago todavía no está habilitado.' }, 503, origin);

  // 3. Pago en Mercado Pago
  const preference = buildPreference({
    id: o.id, total: o.total, reservedUntil: new Date(o.reserved_until).toISOString(), buyerEmail: o.buyer_email, buyerName: o.buyer_name,
    lines: (o.order_items || []).map((i: any) => ({ title: i.ticket_types?.name ?? 'Entrada', quantity: i.quantity, extra: i.ticket_types?.sector === 'extra' })),
  }, origin && ALLOWED.has(origin) && !origin.startsWith("http://") ? origin : SITE_URL, `${SUPABASE_URL}/functions/v1/mp-webhook`);
  const mp = await createPreference(accessToken, orderId, JSON.stringify(preference));
  const pref = mp && mp.ok ? await mp.json() as { id: string; init_point: string } : null;
  if (!pref?.init_point) {
    console.error('preferencia rechazada', mp?.status, mp ? await mp.text().catch(() => '') : 'sin respuesta');
    return json({ error: 'Mercado Pago no respondió. Probá de nuevo en un minuto.' }, 502, origin);
  }
  // Es solo un dato de referencia: se guarda sin demorar a quien está por pagar.
  await later(db('rpc/set_order_preference', { p_order: orderId, p_preference: pref.id })
    .then((r) => { if (!r.ok) console.error('set_order_preference', r.status); }, () => console.error('set_order_preference: corte')));
  return json({ orderId, initPoint: pref.init_point, total: o.total, reservedUntil: o.reserved_until }, 200, origin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  // Una consulta que tarda demasiado o se corta: se contesta con un mensaje claro (sin esto el navegador ve "sin conexión").
  try { return await handle(req, origin); }
  catch (e) {
    console.error('crear-pago: corte', e instanceof Error ? e.name : 'error');
    return json({ error: SLOW }, 503, origin);
  }
});
