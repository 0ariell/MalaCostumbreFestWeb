/**
 * conciliar-auto: trae los pagos de Mercado Pago, los guarda y le pide a la base que los cruce con las compras y las ventas de barra.
 *  - Lo despierta la base (pg_cron + pg_net) con una clave propia: cada minuto la noche de la fiesta, cada 10 min con
 *    movimiento y cada 6 h sin movimiento (private.recon_tick).
 *  - Un dueño lo puede pedir desde el panel ("Conciliar ahora") con su sesión.
 * Solo lee de Mercado Pago. Recupera pagos aprobados cuyo webhook no confirmó la compra.
 * Le pasa a la base cuántos recuperó: si fueron más de cero, el webhook no anduvo y se avisa a los dueños (F3.4).
 * La base decide la emisión y verifica el cupo (confirm_mp_payment), y después concilia.
 */
import { MFA_REQUIRED, ownerMfaOk } from '../_shared/mfa.ts';
import { failureMessage, mapPayment, windowDays } from '../_shared/recon.ts';
import { recoverPayments, type ApiPayment, type RecoverableOrder } from '../_shared/recoverPayments.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://malacostumbrefest.com.ar').replace(/\/$/, '');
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
const rpc = async (name: string, body: unknown) => {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`RPC ${name}: ${r.status}`);
  return await r.json().catch(() => null);
};

/** Pagos de Mercado Pago creados desde `begin`, de a 100 (hasta 3.000). null si Mercado Pago no respondió. */
async function fetchPayments(token: string, begin: string): Promise<unknown[] | null> {
  const all: unknown[] = [];
  for (let offset = 0; offset < 3000; offset += 100) {
    const q = new URLSearchParams({ sort: 'date_created', criteria: 'desc', range: 'date_created', begin_date: begin, end_date: new Date().toISOString(), limit: '100', offset: String(offset) });
    const r = await fetch(`https://api.mercadopago.com/v1/payments/search?${q}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (!r?.ok) return null;
    const page = await r.json() as { results?: unknown[]; paging?: { total?: number } };
    all.push(...(page.results ?? []));
    if (!page.results?.length || all.length >= (page.paging?.total ?? 0)) break;
  }
  return all;
}

/** Lo que comparten las fechas de una misma corrida: los pagos de la cuenta se bajan y se guardan una sola vez. */
interface Run { since: string; payments?: Promise<unknown[] | null>; saved?: boolean }
const newRun = (days: number): Run => ({ since: new Date(Date.now() - days * 864e5).toISOString() });

async function reconcile(eventId: string, source: 'auto' | 'manual', run: Run) {
  const { since } = run;
  const token = Deno.env.get('MP_ACCESS_TOKEN');
  if (!token) { await rpc('recon_finish', { p_event: eventId, p_source: source, p_ok: false, p_fetched: 0, p_since: since, p_message: failureMessage('sin_token') }); return { ok: false, error: failureMessage('sin_token') }; }
  const payments = await (run.payments ??= fetchPayments(token, since));
  if (!payments) { await rpc('recon_finish', { p_event: eventId, p_source: source, p_ok: false, p_fetched: 0, p_since: since, p_message: failureMessage('mp') }); return { ok: false, error: failureMessage('mp') }; }
  try {
    if (!run.saved) await rpc('recon_ingest', { p_event: eventId, p_payments: payments.map(mapPayment) });
    run.saved = true;
  }
  catch { await rpc('recon_finish', { p_event: eventId, p_source: source, p_ok: false, p_fetched: payments.length, p_since: since, p_message: failureMessage('base') }).catch(() => null); return { ok: false, error: failureMessage('base') }; }
  let recovered = 0;
  try {
    recovered = await recoverPayments(eventId, payments as ApiPayment[], async ids => {
      const q = new URLSearchParams({ select: 'id,event_id,status,channel,pay_method,total,mp_payment_id,order_items(ticket_types(sold_outside))',
        event_id: `eq.${eventId}`, id: `in.(${ids.join(',')})`, channel: 'eq.online', pay_method: 'eq.mp',
        status: 'in.(pendiente,expirada)', mp_payment_id: 'is.null' });
      const r = await fetch(`${SUPABASE_URL}/rest/v1/orders?${q}`, {
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }, signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw new Error('No se pudieron consultar las compras pendientes.');
      return await r.json() as RecoverableOrder[];
    }, input => rpc('confirm_mp_payment', input));
  } catch {
    const message = 'No se pudieron recuperar los pagos aprobados. Se reintentará en la próxima conciliación.';
    await rpc('recon_finish', { p_event: eventId, p_source: source, p_ok: false, p_fetched: payments.length, p_since: since, p_message: message });
    return { ok: false, error: message };
  }
  const result = await rpc('recon_finish', { p_event: eventId, p_source: source, p_ok: true, p_fetched: payments.length, p_since: since, p_message: null, p_recovered: recovered }) as { conciliadas?: number; errores?: number } | null;
  return { ok: true, fetched: payments.length, matched: result?.conciliadas ?? 0, errors: result?.errores ?? 0, recovered };
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, origin);
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!bearer || bearer.length > 4000) return json({ error: 'Sin permiso.' }, 401, origin);
  let input: { eventId?: string; days?: number; source?: string } = {};
  try { input = await req.json(); } catch { /* vacío */ }

  try {
    // Llamada automática de la base: clave propia de 64 caracteres.
    if (bearer.length === 64 && await rpc('recon_worker_authorize', { p_token: bearer }) === true) {
      const events = (await rpc('recon_worker_events', {}) ?? []) as string[];
      const results = [];
      const run = newRun(windowDays('auto', null));
      for (const id of events) results.push({ eventId: id, ...await reconcile(id, 'auto', run) });
      return json({ results }, 200, origin);
    }
    // A mano: un dueño con su sesión.
    const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(10000) });
    if (!who.ok) return json({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401, origin);
    const user = await who.json() as { id: string };
    if (!input.eventId || !UUID_RE.test(input.eventId)) return json({ error: 'Pedido inválido.' }, 400, origin);
    const owner = await fetch(`${SUPABASE_URL}/rest/v1/event_roles?select=role&event_id=eq.${input.eventId}&user_id=eq.${user.id}&role=eq.owner&active=eq.true`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }, signal: AbortSignal.timeout(10000) });
    if (!(await owner.json().catch(() => []) as unknown[]).length) return json({ error: 'Solo un dueño puede conciliar.' }, 403, origin);
    if (!await ownerMfaOk(SUPABASE_URL, SERVICE_KEY, user.id, bearer)) return json({ error: MFA_REQUIRED }, 403, origin);
    const out = await reconcile(input.eventId, 'manual', newRun(windowDays('manual', input.days)));
    return json(out, out.ok ? 200 : 502, origin);
  } catch {
    return json({ error: 'No se pudo conciliar. Probá de nuevo en un rato.' }, 503, origin);
  }
});
