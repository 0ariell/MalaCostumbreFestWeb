import type { BrowserContext, Page, Route } from '@playwright/test';

// Supabase simulado con page.route(): corre el código real del build en estados
// con sesión / en venta sin tocar la base de verdad.
import { EVENT_ID as EVENT } from './fixtures/ids';

const now = Date.now();
const iso = (d = 0) => new Date(now + d).toISOString();
const USERS = {
  cliente: { id: '11111111-1111-1111-1111-111111111111', email: 'lucia@example.com', user_metadata: { name: 'Lucía Fernández', dni: '40123456' } },
  owner: { id: '22222222-2222-2222-2222-222222222222', email: 'owner@example.com', user_metadata: { name: 'Martina Owner', dni: '30111222' } },
  rrpp: { id: '33333333-3333-3333-3333-333333333333', email: 'tomi@example.com', user_metadata: { name: 'Tomi Díaz', dni: '38111222' } },
  // Solo mira lo que un dueño le prendió (guest_view): no lee tablas.
  invitado: { id: '44444444-4444-4444-4444-444444444444', email: 'socia@example.com', user_metadata: { name: 'Carla Socia', dni: '32111222' } },
};
const TT = [
  { id: 'aaaaaaa1-0000-0000-0000-000000000001', event_id: EVENT, name: 'General', kind: 'general', description: 'Entrada general a la fiesta.', people_per_unit: 1, bar_credit: 0, max_per_order: 6, sort_order: 1, updated_at: iso(-1e6) },
  { id: 'aaaaaaa1-0000-0000-0000-000000000002', event_id: EVENT, name: 'Entrada + Barra', kind: 'barra', description: 'Tu entrada con saldo para consumir en la barra.', people_per_unit: 1, bar_credit: 10000, max_per_order: 4, sort_order: 2, updated_at: iso(-1e6) },
];
const BATCHES = TT.flatMap((t, i) => [1, 2, 3].map((n) => ({ id: `bbbbbbb${i}-0000-0000-0000-00000000000${n}`, ticket_type_id: t.id, name: `Tanda ${n}`, sort_order: n, price: (i ? 25000 : 15000) + n * 3000, service_fee: 1500, quota: 100, sold: n === 1 ? 92 : 0, reserved: 0, updated_at: iso(-1e6) })));
const EVENT_ROW = { id: EVENT, name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00.000Z', venue: 'Sucht', address: 'Av. Siempreviva 742', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', ends_at: iso(864e5), settings: {}, updated_at: iso(-1e6) };
const ORDER = { id: 'cccccccc-0000-0000-0000-000000000001', event_id: EVENT, buyer_id: USERS.cliente.id, buyer_name: 'Lucía Fernández', buyer_dni: '40123456', buyer_email: 'lucia@example.com', channel: 'online', status: 'pagada', subtotal: 36000, fees: 3000, total: 39000, created_at: iso(-864e5), paid_at: iso(-864e5), created_by: USERS.cliente.id, updated_at: iso(-864e5) };
const TICKETS = [0, 1].map((i) => ({ id: `dddddddd-0000-0000-0000-00000000000${i}`, order_id: ORDER.id, event_id: EVENT, ticket_type_id: TT[0].id, batch_id: BATCHES[0].id, owner_id: USERS.cliente.id, holder_name: i ? 'Sofía Fernández con un nombre larguísimo de verdad' : 'Lucía Fernández', holder_dni: i ? '41222333' : '40123456', status: 'valida', transfers: 0, updated_at: iso(-864e5) }));

type Persona = keyof typeof USERS;
interface Opts { persona?: Persona; latency?: number; orderStatus?: string[]; log?: string[]; settings?: Record<string, unknown> }

/**
 * Reloj de las pruebas: la fiesta de ejemplo es el vie 20/11/2026. Sin esto, desde esa fecha todas las pruebas de compra
 * ven "La venta está cerrada". El reloj arranca el 15/11 a las 15 h (Argentina) y sigue corriendo normal.
 */
export const TEST_NOW = new Date('2026-11-15T15:00:00-03:00');

export async function install(page: Page, opts: Opts & { realClock?: boolean } = {}) {
  // `realClock`: pantallas que no dependen de la venta abierta y calculan con la hora real (escaneos en vivo).
  if (!opts.realClock) await page.clock.install({ time: TEST_NOW });
  await fechaLinks(page);
  return routes(page, opts);
}

/**
 * Links de fecha (F6.1): en Cloudflare el Worker sirve la portada en /fecha/27-11 y /e/<nombre>. `astro preview` no corre
 * el Worker: acá se hace lo mismo (sin los datos metidos en la página; la portada los pide a public_home).
 */
export async function fechaLinks(page: Page) {
  await page.route(/^http:\/\/localhost:\d+\/(fecha|e)\/[^/?#]+\/?(\?[^#]*)?$/, async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const u = new URL(route.request().url());
    return route.fulfill({ response: await route.fetch({ url: `${u.origin}/${u.search}` }) });
  });
}

function routes(page: Page, { persona = 'cliente', latency = 400, orderStatus = ['pendiente', 'pendiente', 'pagada'], log, settings }: Opts = {}) {
  const ev = settings ? { ...EVENT_ROW, settings: { ...EVENT_ROW.settings, ...settings } } : EVENT_ROW;
  let statusCalls = 0;
  const user = USERS[persona];
  const roles = persona === 'owner' ? [{ role: 'owner' }] : persona === 'rrpp' ? [{ role: 'rrpp' }] : persona === 'invitado' ? [{ role: 'invitado' }] : [];
  return page.route(/supabase\.co\//, async (route: Route) => {
    const req = route.request();
    const u = new URL(req.url());
    const p = u.pathname;
    log && log.push(`${req.method()} ${p}${u.search ? '?' + decodeURIComponent(u.search).slice(1, 90) : ''}`);
    await new Promise((r) => setTimeout(r, latency));
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === '/auth/v1/user') return json(user);
    if (p === '/auth/v1/token') return json({ access_token: 'fake', refresh_token: 'fake-r', expires_in: 3600, user });
    if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    if (p === '/rest/v1/rpc/public_home') return json({ brand: null,
      event: { ...ev, slug: '20-11', ends_at: iso(864e5) }, events: [], server_now: iso() });
    if (p === '/rest/v1/rpc/principal_event') return json(EVENT);
    if (p === '/rest/v1/rpc/public_promoter_ref') return json(u.searchParams.get('p_slug'));
    if (p === '/rest/v1/rpc/sync_markers') return json({ events: 'x|1' });
    if (p === '/rest/v1/rpc/my_ticket_secrets') return json(TICKETS.map((t) => ({ ticket_id: t.id, secret: 'secret-' + t.id })));
    if (p === '/rest/v1/rpc/refunds_pending') return json([]);
    // Ventas y transferencias en la base (F5.3): sin datos propios, una página vacía (cada prueba la reemplaza con page.route).
    if (p === '/rest/v1/rpc/sales_page') {
      // Misma cuenta que la función de la base, sobre la compra de ejemplo.
      const b = req.postDataJSON?.() ?? {};
      const grp = (st: string) => (st === 'pagada' ? 'confirmadas' : st === 'pendiente' ? 'pendientes' : 'anuladas');
      const items = [{ order_id: ORDER.id, batch_id: BATCHES[0].id, ticket_type_id: TT[0].id, quantity: 2, unit_price: 18000, unit_fee: 1500 }];
      const all = [{ ...ORDER, items }];
      const rows = all.filter((o: any) => (b.p_status ? grp(o.status) === b.p_status : o.status !== 'pendiente' || b.p_owner)
        && (!b.p_q || `${o.buyer_name} ${o.buyer_dni} ${o.buyer_email} ${o.id}`.toLowerCase().includes(String(b.p_q).toLowerCase())));
      const paid = all.filter((o: any) => o.status === 'pagada');
      return json({ counts: { confirmadas: all.filter((o: any) => grp(o.status) === 'confirmadas').length, pendientes: all.filter((o: any) => grp(o.status) === 'pendientes').length, anuladas: all.filter((o: any) => grp(o.status) === 'anuladas').length },
        paid: { count: paid.length, gross: paid.reduce((a: number, o: any) => a + o.total + (o.balance_paid ?? 0), 0), mp: paid.filter((o: any) => (o.pay_method ?? 'mp') === 'mp').reduce((a: number, o: any) => a + o.total, 0), transfer: 0, cash: 0 },
        matching: rows.length, rows, next: null });
    }
    // Barra (F5.4): sin billeteras ni ventas de barra en los datos de ejemplo.
    if (p === '/rest/v1/rpc/bar_stats') return json({ wallets: 0, sold: 0, used: 0, units: {}, at: new Date().toISOString() });
    // Cobrado por tanda (F5.4): la compra de ejemplo, si está paga.
    if (p === '/rest/v1/rpc/batch_collected') return json(ORDER.status === 'pagada' ? { [BATCHES[0].id]: 2 * 18000 } : {});
    // Compradores en la base (F5.3): las entradas de ejemplo, filtradas como la función.
    if (p === '/rest/v1/rpc/buyers_page') {
      const b = req.postDataJSON?.() ?? {};
      const mine = persona === 'cliente' || persona === 'owner' ? TICKETS : [];
      const q = String(b.p_q ?? '').toLowerCase();
      const rows = mine.filter((t: any) => !q || `${t.holder_name} ${t.holder_dni} ${t.holder_email ?? ''} ${t.id} ${t.order_id}`.toLowerCase().includes(q));
      return json({ total: mine.length, rows: rows.slice(0, b.p_limit ?? 80), at: new Date().toISOString() });
    }
    // Catálogo público (sin sesión): evento + tipos + tandas, como lo arma ticket_catalog.
    if (p === '/rest/v1/rpc/ticket_catalog') return json([{ ...ev, ticket_types: TT.map((t) => ({ ...t, batches: BATCHES.filter((b) => b.ticket_type_id === t.id) })) }]);
    if (p === '/functions/v1/crear-pago') return json({ orderId: 'cccccccc-0000-0000-0000-000000000099', initPoint: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=fake' });
    const table = p.replace('/rest/v1/', '');
    const sel = u.searchParams.get('select');
    if (table === 'event_roles') return json(sel === 'role' ? roles : (persona === 'cliente' ? [] : [{ user_id: user.id, event_id: EVENT, role: persona, active: true }]));
    if (table === 'events') return json(sel && sel.includes('ticket_types(') ? [{ ...ev, ticket_types: TT.map((t) => ({ ...t, batches: BATCHES.filter((b) => b.ticket_type_id === t.id) })) }] : [ev]);
    if (table === 'ticket_types') return json(TT);
    if (table === 'batches') return json(BATCHES);
    if (table === 'orders') {
      if (sel?.startsWith('status,total,buyer_email')) { const s = orderStatus[Math.min(statusCalls++, orderStatus.length - 1)]; return json([{ status: s, total: 39000, buyer_email: user.email, pay_method: 'mp', short_code: 'MC-00001', reserved_until: null, transfer_reported_at: null, contract_total: null, balance_paid: 0, balance_due_at: null }]); }
      return json([ORDER]);
    }
    if (table === 'tickets') {
      const st = u.searchParams.get('status')?.replace(/^eq\./, '');
      const rows = persona === 'cliente' || persona === 'owner' ? TICKETS : [];
      return json(st ? rows.filter((t: any) => t.status === st) : rows);
    }
    if (table === 'order_items') return json([{ order_id: ORDER.id, batch_id: BATCHES[0].id, ticket_type_id: TT[0].id, quantity: 2, unit_price: 18000, unit_fee: 1500 }]);
    if (table === 'promoters') return json(persona === 'rrpp' ? [{ user_id: user.id, event_id: EVENT, code: 'TOMI', slug: 'tomi', active: true, can_sell: true }] : []);
    if (table === 'profiles') return json([{ id: user.id, name: user.user_metadata.name, email: user.email, dni: user.user_metadata.dni }]);
    return json([]);
  });
}

export async function login(ctx: BrowserContext, persona: Persona) {
  const user = USERS[persona];
  await ctx.addInitScript(([s]) => { try { if (!sessionStorage.getItem('__noauth')) localStorage.setItem('mc-auth-session', s); } catch (e) {} }, [JSON.stringify({ access_token: 'fake', refresh_token: 'fake-r', expires_at: Math.floor(Date.now() / 1000) + 3600, user })]);
}

export { USERS, TT, BATCHES, EVENT };
