/**
 * conciliar-mp (plan 13 · C.5): compara los pagos de Mercado Pago con las compras de la base.
 * Lo pide un dueño desde el panel (Ventas → Conciliar). Solo lee: no cambia nada.
 * Devuelve totales de los dos lados y la lista de diferencias para revisar:
 *  - pago_sin_entrada: MP lo aprobó pero la compra no quedó pagada (ver "pagos para devolver").
 *  - entrada_sin_pago: la compra figura pagada online pero MP no tiene ese pago aprobado.
 *  - devuelto_en_mp: MP lo devolvió (o hubo contracargo) pero las entradas siguen válidas.
 *  - monto_distinto: el monto de MP no coincide con el total de la compra.
 */
import { MFA_REQUIRED, ownerMfaOk } from '../_shared/mfa.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://malacostumbrefest.com.ar').replace(/\/$/, '');
// Dominio propio (con y sin www) y la dirección anterior de Cloudflare: todos válidos.
const KNOWN = ['https://malacostumbrefest.com.ar', 'https://www.malacostumbrefest.com.ar', 'https://malacostumbrefestweb.arlmp135.workers.dev'];
const ALLOWED = new Set([SITE_URL, ...KNOWN, 'http://localhost:4321', 'http://127.0.0.1:4321', ...(Deno.env.get('EXTRA_ORIGINS') || '').split(',').filter(Boolean)]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED.has(origin) ? origin : SITE_URL,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Vary': 'Origin',
});
const json = (data: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
const db = async (path: string) => {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }, signal: AbortSignal.timeout(15000) });
  return r.ok ? await r.json() : null;
};

async function handle(req: Request, origin: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, origin);
  const accessToken = Deno.env.get('MP_ACCESS_TOKEN');
  if (!accessToken) return json({ error: 'Mercado Pago todavía no está conectado.' }, 503, origin);

  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const who = jwt ? await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(10000) }) : null;
  if (!who?.ok) return json({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401, origin);
  const user = await who.json() as { id: string };
  let input: { eventId?: string; days?: number } = {};
  try { input = await req.json(); } catch { /* vacío */ }
  if (!input.eventId || !UUID_RE.test(input.eventId)) return json({ error: 'Pedido inválido.' }, 400, origin);
  const owner = await db(`event_roles?select=role&event_id=eq.${input.eventId}&user_id=eq.${user.id}&role=eq.owner&active=eq.true`);
  if (!owner?.length) return json({ error: 'Solo un dueño puede conciliar.' }, 403, origin);
  if (!await ownerMfaOk(SUPABASE_URL, SERVICE_KEY, user.id, jwt)) return json({ error: MFA_REQUIRED }, 403, origin);

  // Pagos de MP de los últimos N días (máximo 90), de a 100.
  const days = Math.min(Math.max(Number(input.days) || 60, 1), 90);
  const begin = new Date(Date.now() - days * 864e5).toISOString();
  const payments: any[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const q = new URLSearchParams({ sort: 'date_created', criteria: 'desc', range: 'date_created', begin_date: begin, end_date: new Date().toISOString(), limit: '100', offset: String(offset) });
    const r = await fetch(`https://api.mercadopago.com/v1/payments/search?${q}`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (!r?.ok) return json({ error: 'Mercado Pago no respondió. Probá de nuevo en un rato.' }, 502, origin);
    const page = await r.json() as { results: any[]; paging: { total: number } };
    payments.push(...page.results);
    if (payments.length >= page.paging.total || !page.results.length) break;
  }
  // PostgREST limita las respuestas grandes. Se pagina para que una noche con
  // más de 1.000 compras no deje operaciones afuera de la conciliación.
  const orders: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await db(`orders?select=id,status,total,mp_payment_id,pay_method,buyer_name,created_at,contract_total&event_id=eq.${input.eventId}&channel=eq.online&created_at=gte.${begin}&order=created_at.asc&limit=1000&offset=${offset}`);
    if (!page) return json({ error: 'No se pudieron leer las compras. Probá de nuevo en un rato.' }, 502, origin);
    orders.push(...page);
    if (page.length < 1000) break;
  }
  const byId = new Map(orders.map((o) => [o.id, o]));
  // Solo pagos de compras de este evento. Una misma cuenta de MP puede cobrar
  // otros eventos y no deben aparecer como diferencias acá.
  const ours = payments.filter((p) => typeof p.external_reference === 'string' && UUID_RE.test(p.external_reference) && byId.has(p.external_reference));
  const approved = ours.filter((p) => p.status === 'approved');
  const approvedIds = new Set(approved.map((p) => String(p.id)));
  const terminalIds = new Set(ours.filter((p) => ['refunded', 'charged_back'].includes(p.status)).map((p) => String(p.id)));
  const issues: { kind: string; orderId: string; paymentId?: string; buyer?: string; mp?: number; total?: number; detail: string }[] = [];

  for (const p of ours) {
    const o = byId.get(p.external_reference);
    if (p.status === 'approved') {
      if (String(o.mp_payment_id) !== String(p.id)) issues.push({ kind: 'pago_sin_entrada', orderId: o.id, paymentId: String(p.id), buyer: o.buyer_name, mp: p.transaction_amount, total: o.total, detail: 'Este es un segundo cobro para la misma compra y debe devolverse.' });
      else if (o.status !== 'pagada' && o.status !== 'reembolsada' && !(o.status === 'expirada' && o.contract_total != null)) issues.push({ kind: 'pago_sin_entrada', orderId: o.id, paymentId: String(p.id), buyer: o.buyer_name, mp: p.transaction_amount, total: o.total, detail: `MP lo aprobó y la compra quedó "${o.status}". Revisá "Pagos para devolver" en Compradores.` });
      else if (Math.round(p.transaction_amount) !== o.total) issues.push({ kind: 'monto_distinto', orderId: o.id, paymentId: String(p.id), buyer: o.buyer_name, mp: p.transaction_amount, total: o.total, detail: 'El monto cobrado no coincide con la compra.' });
    }
    if ((p.status === 'refunded' || p.status === 'charged_back') && o?.status === 'pagada' && String(o.mp_payment_id) === String(p.id)) {
      issues.push({ kind: 'devuelto_en_mp', orderId: o.id, paymentId: String(p.id), buyer: o.buyer_name, mp: p.transaction_amount, total: o.total, detail: p.status === 'charged_back' ? 'Contracargo en MP: las entradas siguen válidas.' : 'Devuelto en MP: las entradas siguen válidas.' });
    }
  }
  for (const o of orders) {
    if (o.status === 'pagada' && o.pay_method === 'mp' && !approvedIds.has(String(o.mp_payment_id)) && !terminalIds.has(String(o.mp_payment_id))) {
      issues.push({ kind: 'entrada_sin_pago', orderId: o.id, paymentId: o.mp_payment_id ?? undefined, buyer: o.buyer_name, total: o.total, detail: 'Figura pagada pero MP no tiene ese pago aprobado en el período.' });
    }
  }
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return json({
    days,
    mp: { approved: approved.length, total: sum(approved.map((p) => Math.round(p.transaction_amount))), fees: sum(approved.map((p) => Math.round((p.fee_details ?? []).reduce((a: number, f: any) => a + (f.amount || 0), 0)))) },
    ours: { paid: orders.filter((o) => o.status === 'pagada' && o.pay_method === 'mp').length, total: sum(orders.filter((o) => o.status === 'pagada' && o.pay_method === 'mp').map((o) => o.total)) },
    issues,
  }, 200, origin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  // Una consulta que tarda demasiado o se corta: se contesta con un mensaje claro (sin esto el navegador ve "sin conexión").
  try { return await handle(req, origin); }
  catch (e) {
    console.error('conciliar-mp: corte', e instanceof Error ? e.name : 'error');
    return json({ error: 'El sistema tardó demasiado. Probá de nuevo en un rato.' }, 503, origin);
  }
});
