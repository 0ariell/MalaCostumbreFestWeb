/**
 * crear-pago: la única puerta para comprar online.
 *  1. Verifica la sesión del comprador con Supabase Auth.
 *  2. Crea la orden en la base (create_order_for: precios, cupos y aforo salen de la base).
 *  3. Según el medio (plan 14):
 *     - gratis (total 0): se confirma en el momento y se emiten las entradas;
 *     - transferencia: queda reservada (2 horas por defecto) y devuelve alias, monto y código;
 *     - Mercado Pago: arma el pago por el total exacto y devuelve el link.
 * Si Mercado Pago falla, la reserva se libera en el momento.
 */
import { buildPreference, UUID_RE } from '../_shared/mp.ts';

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

async function db(path: string, body?: unknown) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, origin);

  // 1. Sesión
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'Tenés que iniciar sesión para comprar.' }, 401, origin);
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${jwt}` } });
  if (!who.ok) return json({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401, origin);
  const user = await who.json() as { id: string };

  // 2. Orden
  let input: { eventId?: string; items?: { ticketTypeId: string; quantity: number }[]; buyer?: { name: string; dni: string; email: string }; promoterCode?: string; coupon?: string; method?: 'mp' | 'transferencia'; vibe?: 'cornudo' | 'infiel'; salesLinkToken?: string };
  try { input = await req.json(); } catch { return json({ error: 'Pedido inválido.' }, 400, origin); }
  if (!input.eventId || !UUID_RE.test(input.eventId) || !Array.isArray(input.items) || !input.buyer) return json({ error: 'Pedido inválido.' }, 400, origin);
  if (input.salesLinkToken && !UUID_RE.test(input.salesLinkToken)) return json({ error: 'Link de reserva inválido.' },400,origin);
  const buyer = { name: input.buyer.name, dni: input.buyer.dni, email: input.buyer.email, vibe: input.vibe === 'cornudo' || input.vibe === 'infiel' ? input.vibe : null };
  const created = input.salesLinkToken ? await db('rpc/create_sales_link_order_for', {
    p_user: user.id, p_token: input.salesLinkToken, p_buyer: buyer,
  }) : await db('rpc/create_order_for', {
    p_user: user.id,
    p_event: input.eventId,
    p_items: input.items.slice(0, 20).map((i) => ({ ticket_type_id: i.ticketTypeId, quantity: i.quantity })),
    p_buyer: buyer,
    p_promoter_code: input.promoterCode || null,
    p_coupon: input.coupon || null,
  });
  if (!created.ok) return json({ error: (created.data as { message?: string })?.message || 'No se pudo crear la compra.' }, 400, origin);
  const orderId = created.data as string;

  const order = await db(`orders?id=eq.${orderId}&select=id,total,pay_method,short_code,reserved_until,buyer_email,buyer_name,events(is_sandbox),order_items(quantity,ticket_types(name))`);
  const o = (order.data as any[])?.[0];
  if (!o) return json({ error: 'No se pudo leer la compra.' }, 500, origin);
  const cancel = () => db('rpc/confirm_mp_payment', { p_order: orderId, p_payment_id: null, p_status: 'cancelled', p_amount: 0, p_currency: 'ARS' });

  // Gratis: sin pago, se emiten las entradas en el momento.
  if (o.total === 0 && o.pay_method === 'gratis') {
    const done = await db('rpc/confirm_free_order', { p_order: orderId });
    if (!done.ok) { await cancel(); return json({ error: (done.data as { message?: string })?.message || 'No se pudo sacar el QR.' }, 400, origin); }
    return json({ orderId, free: true, total: 0 }, 200, origin);
  }

  // Transferencia: queda reservada y se devuelven los datos para transferir.
  if (input.method === 'transferencia') {
    const t = await db('rpc/set_order_transfer', { p_order: orderId });
    if (!t.ok) { await cancel(); return json({ error: (t.data as { message?: string })?.message || 'No se pudo reservar.' }, 400, origin); }
    return json({ orderId, transfer: t.data, total: o.total }, 200, origin);
  }

  // Fiesta de prueba: Mercado Pago se simula en la web (nunca un pago real).
  if (o.events?.is_sandbox) {
    const base = origin && ALLOWED.has(origin) ? origin : SITE_URL;
    return json({ orderId, initPoint: `${base}/prueba/pagar?orden=${orderId}`, total: o.total, reservedUntil: o.reserved_until, sandbox: true }, 200, origin);
  }

  const accessToken = Deno.env.get('MP_ACCESS_TOKEN');
  if (!accessToken) { await cancel(); return json({ error: 'El pago con Mercado Pago todavía no está habilitado.' }, 503, origin); }

  // 3. Pago en Mercado Pago
  const preference = buildPreference({
    id: o.id, total: o.total, reservedUntil: new Date(o.reserved_until).toISOString(), buyerEmail: o.buyer_email, buyerName: o.buyer_name,
    lines: (o.order_items || []).map((i: any) => ({ title: i.ticket_types?.name ?? 'Entrada', quantity: i.quantity })),
  }, origin && ALLOWED.has(origin) && !origin.startsWith("http://") ? origin : SITE_URL, `${SUPABASE_URL}/functions/v1/mp-webhook`);
  const mp = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': orderId },
    body: JSON.stringify(preference),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  const pref = mp && mp.ok ? await mp.json() as { id: string; init_point: string } : null;
  if (!pref?.init_point) {
    // Sin link de pago no tiene sentido retener el cupo.
    await cancel();
    console.error('preferencia rechazada', mp?.status, mp ? await mp.text().catch(() => '') : 'sin respuesta');
    return json({ error: 'Mercado Pago no respondió. Probá de nuevo en un minuto.' }, 502, origin);
  }
  await db('rpc/set_order_preference', { p_order: orderId, p_preference: pref.id });
  return json({ orderId, initPoint: pref.init_point, total: o.total, reservedUntil: o.reserved_until }, 200, origin);
});
