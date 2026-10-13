import type { DB } from '@/lib/domain/types';
import { EVENT_CONTENT } from '@/config/event';
import { supabaseUrl, supabaseKey } from '@/config/supabase';
import { auth, authStore } from '../auth';

export function camelRow(row: Record<string, any>): any {
  return Object.fromEntries(Object.entries(row).map(([k,v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v]));
}
const empty = (): DB => ({
  version: 1,
  event: { id: '', name: EVENT_CONTENT.name, date: EVENT_CONTENT.startsAt, venue: EVENT_CONTENT.venue, address: EVENT_CONTENT.address, doorsOpen: EVENT_CONTENT.doors, minAge: 18, capacity: 0, status: 'borrador' },
  profiles: [], roles: [], ticketTypes: [], batches: [], promoters: [], orders: [], tickets: [], wallets: [], walletTxns: [], guests: [], checkins: [], cash: [], products: [], barSales: [], rules: [], coupons: [], blacklist: [], audit: [],
  settings: { mpFeePct: 0, reservationMinutes: 15, transferDeadlineHours: 24, qrRotationSeconds: 30 },
});
let db = empty();
let status = { loading: false, error: '', ready: false };
const listeners = new Set<() => void>();
let pending: Promise<void> | null = null;
let generation = 0;
let identity = '';
let lastLoaded = 0;
function emit() { listeners.forEach(fn => fn()); }
async function rows(table: string, token: string | null, filter = ''): Promise<any[]> {
  const result: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const response = await fetch(`${supabaseUrl}/rest/v1/${table}?select=*&limit=500&offset=${offset}${filter}`, {
      headers: { apikey: supabaseKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(response.status === 404 ? 'El sistema está en preparación. Todavía falta configurar la base de datos.' : 'No pudimos cargar los datos. Intentá nuevamente.');
    const page = await response.json();
    result.push(...page.map(camelRow));
    if (page.length < 500) return result;
  }
}
const tables = { profiles:'profiles', roles:'event_roles', ticketTypes:'ticket_types', batches:'batches', promoters:'promoters', orders:'orders', tickets:'tickets', wallets:'wallets', walletTxns:'wallet_txns', guests:'guest_list', checkins:'checkins', cash:'cash_ledger', products:'bar_products', barSales:'bar_sales', rules:'commission_rules', coupons:'coupons', blacklist:'blacklist', audit:'audit_log' } as const;
async function refresh(force = false) {
  if (pending) return pending;
  if (!force && Date.now() - lastLoaded < 30000) return;
  const current = generation;
  status = { ...status, loading: true, error: '' }; emit();
  pending = (async () => {
    try {
      const token = await auth.accessToken();
      const events = await rows('events', token, '&order=starts_at.desc');
      const event = events.find(e => e.status === 'en_venta') || events[0];
      if (!event) throw new Error('Todavía no hay un evento publicado.');
      const next = empty();
      next.event = { ...event, date: event.startsAt };
      next.settings = { ...next.settings, ...camelRow(event.settings || {}) };
      const entries = Object.entries(tables).filter(([key]) => token || ['ticketTypes','batches'].includes(key));
      await Promise.all(entries.map(async ([key, table]) => {
        // RLS en el servidor decide qué registros puede leer cada usuario.
        const eventTables = !['profiles','batches','walletTxns'].includes(key);
        (next as any)[key] = await rows(table, token, eventTables ? `&event_id=eq.${encodeURIComponent(event.id)}` : '');
      }));
      next.batches = next.batches.filter(b => next.ticketTypes.some(t => t.id === b.ticketTypeId));
      if (token) {
        const items = await rows('order_items', token);
        next.orders = next.orders.map(o => ({ ...o, items: items.filter(i => i.orderId === o.id) }));
        next.tickets = next.tickets.map(t => ({ ...t, qrSecret: '' }));
        next.audit = next.audit.map(a => ({ ...a, actorName: next.profiles.find(p => p.id === a.actorId)?.name || 'Usuario', detail: JSON.stringify(a.detail) }));
      }
      if (current !== generation) return;
      db = next; status = { loading: false, error: '', ready: true }; lastLoaded = Date.now();
    } catch (error) {
      if (current !== generation) return;
      db = empty(); status = { loading: false, error: error instanceof Error ? error.message : 'No pudimos cargar los datos.', ready: false }; lastLoaded = Date.now();
    } finally { pending = null; emit(); }
  })();
  return pending;
}
authStore.subscribe(() => {
  const nextIdentity = authStore.snapshot()?.id || '';
  if (nextIdentity === identity) return;
  identity = nextIdentity; generation++; lastLoaded = 0;
  db = empty(); status = { loading: false, error: '', ready: false }; emit();
  const previous = pending;
  void Promise.resolve(previous).then(() => refresh(true));
});
export const remoteStore = {
  get: () => db,
  status: () => status,
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  refresh,
};
if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => { if (listeners.size) void refresh(); });
  window.setInterval(() => { if (listeners.size && document.visibilityState === 'visible' && authStore.rolesSnapshot().length) void refresh(); }, 60000);
}
