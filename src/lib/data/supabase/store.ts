import type { DB, Role } from '@/lib/domain/types';
import { EVENT_CONTENT } from '@/config/event';
import { supabaseUrl, supabaseKey, activeEventId, sandboxEventId, realEventId } from '@/config/supabase';
import { auth, authStore } from '../auth';
import { recordError } from '@/lib/errorLog';
import { isLive, onChanges } from '@/lib/realtime/changes';

/**
 * Datos del panel desde Supabase, gastando lo mínimo (plan maestro §2.7).
 *
 * El recurso que primero se agota en el plan gratis es el tráfico que sale de la base.
 * Por eso:
 *  1. Carga completa una sola vez (o la recupera de la caché del dispositivo).
 *  2. Después, cada pocos segundos pregunta a la base "qué tablas cambiaron"
 *     (sync_markers: última modificación y cantidad por tabla) y baja SOLO las
 *     filas cambiadas de esas tablas (updated_at >= último visto − 30 s).
 *  3. Si una tabla perdió filas (algo se borró) o la cuenta no coincide, recarga
 *     solo esa tabla. Cada 15 minutos, una carga completa de control.
 *  4. Consulta seguido mientras hay actividad y espacia las consultas cuando no la hay.
 */

function camelRow(row: Record<string, any>): any {
  return Object.fromEntries(Object.entries(row).map(([k,v]) => [k.replace(/_([a-z])/g, (_,c) => c.toUpperCase()),v]));
}
const empty = (): DB => ({
  version:1,event:{id:'',name:EVENT_CONTENT.name,date:EVENT_CONTENT.startsAt,venue:EVENT_CONTENT.venue,address:EVENT_CONTENT.address,doorsOpen:EVENT_CONTENT.doors,minAge:18,capacity:0,status:'borrador'},
  profiles:[],roles:[],ticketTypes:[],batches:[],promoters:[],orders:[],tickets:[],wallets:[],products:[],barSales:[],blacklist:[],audit:[],invitations:[],
  settings:{mpFeePct:0,reservationMinutes:15,transferDeadlineHours:24,qrRotationSeconds:30,depositDueTime:'04:00'},
});
const tables = {profiles:'profiles',roles:'event_roles',ticketTypes:'ticket_types',batches:'batches',promoters:'promoters',orders:'orders',tickets:'tickets',wallets:'wallets',products:'bar_products',barSales:'bar_sales',blacklist:'blacklist',audit:'audit_log',invitations:'event_invitations'} as const;
type TableKey = keyof typeof tables;
/** Orden de carga: los padres antes que los hijos (tandas dependen de tipos, etc.). */
const LOAD_ORDER: TableKey[] = ['profiles','roles','ticketTypes','batches','promoters','orders','tickets','wallets','products','barSales','blacklist','invitations','audit'];
/** Clave primaria de cada tabla (para combinar filas nuevas con las que ya hay). */
const PRIMARY: Partial<Record<TableKey, string[]>> = { roles: ['userId','eventId','role'], promoters: ['userId','eventId'], blacklist: ['eventId','dni'] };
const rowKey = (key: TableKey, r: any) => (PRIMARY[key] ?? ['id']).map((f) => r[f]).join('|');
/** El historial se usa para "último cambio": alcanza con lo más reciente. */
export const AUDIT_LIMIT = 300;

function tablesForRoles(roles: Role[],signedIn: boolean): TableKey[] {
  if (!signedIn) return ['ticketTypes','batches'];
  if (roles.includes('owner')) return Object.keys(tables) as TableKey[];
  // El invitado no lee tablas (sus datos vienen de guest_view): solo su perfil.
  if (!isStaffRoles(roles)) return roles.includes('invitado') ? ['profiles'] : ['profiles','ticketTypes','batches','orders','tickets','wallets'];
  const selected = new Set<TableKey>(['profiles','ticketTypes','batches','orders','tickets','wallets']);
  if (roles.some(r => r === 'rrpp' || r === 'organizador')) {
    for (const key of ['roles','promoters'] as TableKey[]) selected.add(key);
  }
  if (roles.includes('barra')) { selected.add('products'); selected.add('barSales'); }
  return [...selected];
}

let db = empty();
let status = {loading:false,error:'',ready:false};
/**
 * Alcance de la página (plan 13 · A.8.3):
 *  - 'public' (por defecto): web pública. Sin sesión, el catálogo en UN pedido sin permiso previo (CORS);
 *    con sesión, "todo lo mío" en UN pedido (my_bootstrap). Sin consultas periódicas.
 *  - 'staff': panel, puerta y barra. Carga por rol, caché del dispositivo y sincronización incremental.
 * Se decide por la dirección (/panel y /staff → 'staff'), así no depende del orden en que cargan las islas.
 */
type Scope = 'public' | 'staff';
export const scopeForPath = (path: string): Scope => /^\/(panel|staff)(\/|$)/.test(path) ? 'staff' : 'public';
let scope: Scope = typeof location !== 'undefined' ? scopeForPath(location.pathname) : 'public';
/** Claves de QR de las entradas propias (vienen con my_bootstrap; nunca se guardan en la caché). */
let secrets: Record<string,string> = {};
let secretsAt = 0;
const listeners = new Set<() => void>();
let pending: Promise<unknown> | null = null;
let generation = 0;
let identity = ':';
const identityNow = () => scope === 'public'
  ? `public:${authStore.snapshot()?.id || ''}`
  : `${authStore.snapshot()?.id || ''}:${[...authStore.rolesSnapshot()].sort().join(',')}`;
let lastLoaded = 0;
let lastFull = 0;
/** Marcadores por tabla de la última sincronización ("última modificación|cantidad"). */
let markers: Record<string, string> | null = null;
/** Bytes bajados desde que abrió la página (para medir y mostrar). */
let bytesIn = 0;
function emit() { listeners.forEach(fn => fn()); }

const orderBy: Record<string,string> = {event_roles:'user_id.asc,event_id.asc,role.asc',promoters:'user_id.asc,event_id.asc',blacklist:'event_id.asc,dni.asc',order_items:'order_id.asc,batch_id.asc',audit_log:'id.desc'};
async function rows(table: string,token: string | null,filters: Record<string,string> = {},max = Infinity): Promise<any[]> {
  const result: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const query = new URLSearchParams({select:'*',limit:String(Math.min(500,max - result.length)),offset:String(offset),order:orderBy[table] || 'id.asc',...filters});
    const response = await fetch(`${supabaseUrl}/rest/v1/${table}?${query}`,{
      headers:{apikey:supabaseKey,...(token ? {Authorization:`Bearer ${token}`} : {})},signal:AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(response.status === 404 ? 'El sistema está en preparación. Todavía falta configurar la base de datos.' : 'No pudimos cargar los datos. Intentá nuevamente.');
    const text = await response.text();
    bytesIn += text.length;
    const page = JSON.parse(text || '[]');
    if (!Array.isArray(page)) throw new Error('No pudimos leer la respuesta del sistema.');
    result.push(...page.map(camelRow));
    if (page.length < 500 || result.length >= max) return result;
  }
}
async function relatedRows(table: string,column: string,ids: string[],token: string | null,filters: Record<string,string> = {}): Promise<any[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  const result: any[] = [];
  for (let i=0; i<unique.length; i+=100) {
    result.push(...await rows(table,token,{...filters,[column]:`in.(${unique.slice(i,i+100).join(',')})`}));
  }
  return result;
}

interface Ctx { token: string | null; roles: Role[]; userId?: string; owner: boolean; customer: boolean; eventId: string }

/** Lee una tabla completa o, con `since`, solo las filas modificadas desde ese momento. */
async function loadTable(key: TableKey, ctx: Ctx, base: DB, since?: string): Promise<any[]> {
  const delta: Record<string,string> = since ? { updated_at: `gte.${since}` } : {};
  switch (key) {
    case 'batches': return relatedRows('batches','ticket_type_id',base.ticketTypes.map(t => t.id),ctx.token,delta);
    case 'wallets': return ctx.owner ? rows('wallets',ctx.token,{event_id:`eq.${ctx.eventId}`,...delta}) : relatedRows('wallets','id',base.tickets.map(t => t.walletId || ''),ctx.token,delta);
    case 'audit': {
      // Sin "since": lo más reciente. Con "since": solo los registros nuevos (el historial no se edita).
      const lastId = base.audit.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
      return rows('audit_log',ctx.token,{event_id:`eq.${ctx.eventId}`,...(since && lastId ? {id:`gt.${lastId}`} : {})},AUDIT_LIMIT);
    }
    default: {
      const filters: Record<string,string> = key === 'profiles' ? {} : {event_id:`eq.${ctx.eventId}`};
      if (ctx.customer && ctx.userId) {
        if (key === 'profiles') filters.id=`eq.${ctx.userId}`;
        if (key === 'orders') filters.buyer_id=`eq.${ctx.userId}`;
        if (key === 'tickets') filters.owner_id=`eq.${ctx.userId}`;
      }
      // RLS sigue siendo la autoridad, también para el alcance del staff.
      return rows(tables[key],ctx.token,{...filters,...delta});
    }
  }
}

/** Combina filas nuevas con las existentes por clave primaria (sin duplicar). */
export function mergeRows(key: TableKey, current: any[], incoming: any[]): any[] {
  if (!incoming.length) return current;
  const map = new Map(current.map(r => [rowKey(key,r),r]));
  for (const r of incoming) {
    const k = rowKey(key,r);
    const prev = map.get(k);
    // Las órdenes traen sus ítems aparte: si una orden cambió de estado, conserva sus ítems.
    map.set(k, key === 'orders' && prev && !r.items ? {...r,items:prev.items} : r);
  }
  const merged = [...map.values()];
  return key === 'audit' ? merged.sort((a,b) => Number(b.id) - Number(a.id)).slice(0,AUDIT_LIMIT) : merged;
}

/** Ajustes finales: ítems de órdenes nuevas, secretos de QR fuera, nombres en el historial. */
async function finalize(next: DB, ctx: Ctx): Promise<DB> {
  if (ctx.token) {
    const missing = next.orders.filter(o => !o.items).map(o => o.id);
    if (missing.length) {
      const items = await relatedRows('order_items','order_id',missing,ctx.token);
      const byOrder = new Map<string,any[]>();
      for (const item of items) { const g = byOrder.get(item.orderId) || []; g.push(item); byOrder.set(item.orderId,g); }
      next.orders = next.orders.map(o => o.items ? o : {...o,items:byOrder.get(o.id) || []});
    }
  } else next.orders = next.orders.map(o => o.items ? o : {...o,items:[]});
  next.tickets = next.tickets.map(t => ({...t,qrSecret:''}));
  const names = new Map(next.profiles.map(p => [p.id,p.name]));
  next.audit = next.audit.map(a => ({...a,id:String(a.id),actorName:names.get(a.actorId) || (a.actorId ? 'Usuario' : 'Sistema'),detail:typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail ?? {})}));
  return next;
}

async function context(): Promise<Ctx> {
  // La sesión se verifica una vez (y después cada minuto, en auth.ts), no en cada sincronización.
  if (!authStore.statusSnapshot().ready) await auth.bootstrap();
  const token = await auth.accessToken();
  const roles = authStore.rolesSnapshot();
  return { token, roles, userId: authStore.snapshot()?.id, owner: roles.includes('owner'),
    customer: !roles.some(r => ['owner','organizador','rrpp','puerta','barra'].includes(r)), eventId: activeEventId };
}
/** Equipo que opera (sincroniza por marcadores). El invitado no: la base no le da marcadores ni avisos. */
const isStaffRoles = (roles: Role[]) => roles.some(r => r !== 'cliente' && r !== 'invitado');

async function fetchMarkers(token: string): Promise<Record<string,string> | null> {
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/sync_markers`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_event: activeEventId }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const text = await response.text();
    bytesIn += text.length;
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : null;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// Caché del dispositivo: al reabrir el panel se muestra lo último al instante y
// solo se baja lo que cambió. Solo para el equipo; se borra al salir o cambiar de cuenta.
// ---------------------------------------------------------------------------
// La fiesta de prueba guarda su copia aparte: nunca se mezcla con la real.
// Cada fecha guarda la suya: al cambiar de fecha nunca se ven datos de la otra.
const CACHE_KEY = sandboxEventId ? `mc-cache-prueba-${sandboxEventId}` : activeEventId === realEventId ? 'mc-cache-v1' : `mc-cache-v1-${activeEventId}`;
const CACHE_MAX_AGE = 12 * 3600e3;
interface Cached { identity: string; markers: Record<string,string>; db: DB; savedAt: number; lastFull: number }
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function saveCache() {
  if (typeof localStorage === 'undefined' || !markers) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const value: Cached = { identity, markers: markers!, db, savedAt: Date.now(), lastFull };
      const text = JSON.stringify(value);
      if (text.length < 4_000_000) localStorage.setItem(CACHE_KEY, text); else localStorage.removeItem(CACHE_KEY);
    } catch { /* almacenamiento lleno o bloqueado: se sigue sin caché */ }
  }, 300);
}
function readCache(forIdentity: string): Cached | null {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as Cached | null;
    if (!value || value.identity !== forIdentity || Date.now() - value.savedAt > CACHE_MAX_AGE) return null;
    return value;
  } catch { return null; }
}
function clearCache() {
  try {
    localStorage.removeItem(CACHE_KEY);
    // Al salir o cambiar de cuenta se borran también las copias de las otras fechas.
    for (const k of Object.keys(localStorage)) if (k.startsWith('mc-cache-v1-')) localStorage.removeItem(k);
  } catch { /* sin almacenamiento */ }
}

// ---------------------------------------------------------------------------
// Web pública: un solo pedido
// ---------------------------------------------------------------------------
/**
 * Catálogo público en un pedido: evento + tipos + tandas anidados. La clave pública va en la URL
 * (no en una cabecera) para que el navegador no haga el pedido previo de permiso (CORS):
 * es un GET "simple" y sale apenas carga la página. La misma URL sirve para pedirlo desde el HTML.
 */
export function catalogUrl(eventId = activeEventId): string {
  // ticket_catalog: evento + tipos + tandas, sin cuántas se vendieron ni reservaron (eso lo ve solo el equipo).
  const q = new URLSearchParams({ p_event: eventId, apikey: supabaseKey });
  return `${supabaseUrl}/rest/v1/rpc/ticket_catalog?${q}`;
}
/**
 * Tanda del catálogo público (catalog_batches): trae lugares disponibles, no los contadores. Se arma un cupo equivalente:
 * con "Decir cuántas quedan" llega `remaining` (lugares reales); si no, `available_units` (tope de una compra).
 * Una tanda que tenía cupo y se agotó (una mesa vendida) se marca vendida, para que la web diga "vendida".
 */
export function publicBatch(b: any): any {
  if (b.available_units == null && b.remaining == null) return b;
  const left = Number(b.remaining ?? b.available_units ?? 0);
  if (b.has_capacity && left <= 0) return { ...b, quota: 1, sold: 1, reserved: 0 };
  // has_sales: la tanda ya vendió algo (sirve para el "vendida a $X"); se suma 1 al cupo para no tocar lo disponible.
  return b.has_sales ? { ...b, quota: left + 1, sold: 1, reserved: 0 } : { ...b, quota: left, sold: 0, reserved: 0 };
}
declare global { interface Window { __mcCatalog?: Promise<Response>; __mcCatalogId?: string } }
async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(response.status === 404 ? 'El sistema está en preparación. Todavía falta configurar la base de datos.' : 'No pudimos cargar los datos. Intentá nuevamente.');
  const text = await response.text();
  bytesIn += text.length;
  return JSON.parse(text || 'null');
}
interface PublicData { event: any | null; ticketTypes: any[]; batches: any[]; orders?: any[]; tickets?: any[]; wallets?: any[]; secrets?: Record<string,string> }
async function anonCatalog(): Promise<PublicData> {
  // Si la página ya lo pidió desde el HTML (antes de bajar el código), se usa esa respuesta.
  // Solo si es el de la misma fecha que va a mostrar la página (varias fechas: link ?fecha=).
  const early = typeof window !== 'undefined' && (!window.__mcCatalogId || window.__mcCatalogId === activeEventId) ? window.__mcCatalog : undefined;
  if (typeof window !== 'undefined') window.__mcCatalog = undefined;
  const rows = early
    ? await early.then(async (r) => { if (!r.ok) throw new Error('catálogo'); const t = await r.text(); bytesIn += t.length; return JSON.parse(t || '[]'); }).catch(() => fetchJson(catalogUrl()))
    : await fetchJson(catalogUrl());
  const event = Array.isArray(rows) ? rows[0] : null;
  if (!event) return { event: null, ticketTypes: [], batches: [] };
  const types = (event.ticket_types || []) as any[];
  const batches = types.flatMap((t) => t.batches || []).map(publicBatch);
  delete event.ticket_types;
  return { event, ticketTypes: types.map(({ batches: _b, ...t }) => t), batches };
}
async function myBootstrap(token: string): Promise<PublicData> {
  const data = await fetchJson(`${supabaseUrl}/rest/v1/rpc/my_bootstrap`, {
    method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_event: activeEventId }),
  });
  return {
    event: data?.event ?? null, ticketTypes: data?.ticket_types ?? [],
    // Con sesión, la base manda solo los lugares que quedan (no cuántos se vendieron). Una tanda que tenía cupo y se agotó
    // (una mesa vendida) llega con 0: se marca como vendida para que la web diga "vendida" y no "no disponible".
    // Si la fecha dice cuántas quedan, la base suma 'remaining' (lugares reales): se usa ese, no el tope por persona
    // (con tope 1 la web decía "Queda 1" aunque quedaran cientos). El tope por persona lo sigue poniendo la compra.
    batches: (data?.batches ?? []).map(publicBatch),
    orders: (data?.orders ?? []).map((o: any) => ({ ...o, items: (o.items ?? []).map(camelRow) })),
    tickets: data?.tickets ?? [], wallets: data?.wallets ?? [], secrets: data?.secrets ?? {},
  };
}
async function loadPublic(): Promise<DB> {
  const token = await auth.accessToken();
  const data = token ? await myBootstrap(token) : await anonCatalog();
  secrets = data.secrets ?? {}; secretsAt = Date.now();
  if (!data.event) return empty();
  const next = empty();
  next.event = { ...camelRow(data.event), date: data.event.starts_at };
  next.settings = { ...next.settings, ...camelRow(data.event.settings || {}) };
  next.ticketTypes = data.ticketTypes.map(camelRow);
  next.batches = data.batches.map(camelRow);
  next.orders = (data.orders ?? []).map((o) => { const c = camelRow(o); return { ...c, items: o.items }; });
  next.tickets = (data.tickets ?? []).map((t) => ({ ...camelRow(t), qrSecret: '' }));
  next.wallets = (data.wallets ?? []).map(camelRow);
  const me = authStore.snapshot();
  if (me) next.profiles = [me];
  return next;
}

// ---------------------------------------------------------------------------
// Carga completa
// ---------------------------------------------------------------------------
let again = false;
/**
 * Alguna pantalla pidió "toda la base" (puerta, barra, la web pública). El panel ya no la usa (plan F5.5): sin esto,
 * cada guardado del panel (que llama a sync/refresh por si alguna pantalla la tiene abierta) la bajaría entera igual.
 */
let wanted = false;
/** Carga pedida a propósito (al abrir una pantalla que la usa o con "Reintentar"). Después de guardar, usar `sync`. */
async function refresh(force = false): Promise<void> {
  wanted = true;
  return load(force);
}
async function load(force: boolean, full = false): Promise<void> {
  // Si ya hay una carga en curso y piden datos frescos (por ejemplo, después de guardar),
  // se encadena otra al terminar: la que está en curso pudo haber leído antes del cambio.
  if (pending) {
    if (force) again = true;
    return pending.then(() => { if (again) { again = false; return load(true, full); } });
  }
  // Con datos ya cargados (de la base o de la caché), el equipo trae solo lo que cambió:
  // la carga completa queda para cuando no hay nada, cambia la cuenta o pasan 15 min (ver sync).
  if (scope === 'staff' && !full && status.ready && markers && isStaffRoles(authStore.rolesSnapshot()) && Date.now() - lastFull < FULL_RELOAD_EVERY_MS) { await sync(); return; }
  if (!force && Date.now()-lastLoaded < 30000) return;
  if (identity === ':') identity = identityNow();
  const current = generation;
  status = {...status,loading:true,error:''}; emit();
  const job = (async () => {
    try {
      if (scope === 'public') {
        const next = await loadPublic();
        if (current !== generation) return;
        db = next; status = {loading:false,error:'',ready:true}; lastLoaded = lastFull = Date.now();
        return;
      }
      const ctx = await context();
      if (current !== generation) return;
      // Recién abierto y con caché de este mismo usuario y permisos: se muestra al instante
      // y se trae solo lo que cambió desde entonces (en vez de bajar todo de nuevo).
      if (!status.ready && isStaffRoles(ctx.roles) && typeof window !== 'undefined') {
        const cached = readCache(identity);
        if (cached) {
          db = cached.db; markers = cached.markers; lastFull = cached.lastFull; lastLoaded = cached.savedAt;
          status = {loading:false,error:'',ready:true};
          setTimeout(() => { void sync(); }, 0);
          return;
        }
      }
      // Marcadores ANTES de leer: si algo cambia mientras se lee, la próxima sincronización lo trae.
      const markersAtLoad = ctx.token && isStaffRoles(ctx.roles) ? await fetchMarkers(ctx.token) : null;
      const [event] = await rows('events',ctx.token,{id:`eq.${activeEventId}`});
      // Evento en borrador: para el público no es un error, es "la venta abre pronto".
      if (!event) {
        if (current !== generation) return;
        db=empty(); status={loading:false,error:'',ready:true}; lastLoaded=lastFull=Date.now(); markers=markersAtLoad;
        return;
      }
      let next = empty();
      next.event = {...event,date:event.startsAt};
      next.settings = {...next.settings,...camelRow(event.settings || {})};
      ctx.eventId = event.id;
      const selected = new Set(tablesForRoles(ctx.roles,!!ctx.token));
      // Primero lo que no depende de otras tablas, en paralelo; después los dependientes.
      const dependent: TableKey[] = ['batches','wallets'];
      await Promise.all(LOAD_ORDER.filter(k => selected.has(k) && !dependent.includes(k)).map(async k => { (next as any)[k] = await loadTable(k,ctx,next); }));
      for (const k of dependent) if (selected.has(k)) (next as any)[k] = await loadTable(k,ctx,next);
      next = await finalize(next,ctx);
      if (current !== generation) return;
      db=next; status={loading:false,error:'',ready:true}; lastLoaded=lastFull=Date.now(); markers=markersAtLoad;
      saveCache();
    } catch (error) {
      recordError(error, { area: 'carga de datos', source: 'supabase' });
      if (current !== generation) return;
      db=empty(); status={loading:false,error:error instanceof Error ? error.message : 'No pudimos cargar los datos.',ready:false}; lastLoaded=Date.now();
    } finally { pending=null; emit(); }
  })();
  pending = job;
  return job;
}

// ---------------------------------------------------------------------------
// Sincronización incremental
// ---------------------------------------------------------------------------
const parse = (m?: string) => { const [max = '', count = '0'] = (m || '').split('|'); return { max, count: Number(count) }; };
const FULL_RELOAD_EVERY_MS = 15 * 60e3;

/** Trae solo lo que cambió. Devuelve true si hubo cambios. */
async function sync(): Promise<boolean> {
  if (!wanted) return false;
  if (pending) { await pending; }
  if (!markers || !status.ready || Date.now() - lastFull > FULL_RELOAD_EVERY_MS) {
    const before = markers ? JSON.stringify(markers) : '';
    await load(true, true);
    return before !== JSON.stringify(markers);
  }
  const current = generation;
  const job = (async (): Promise<boolean> => {
    const ctx = await context();
    if (!ctx.token || !isStaffRoles(ctx.roles)) return false;
    const now = await fetchMarkers(ctx.token);
    if (!now || current !== generation) return false;
    const changed = Object.keys(now).filter(t => now[t] !== markers![t]);
    if (!changed.length) { markers = now; return false; }
    if (changed.includes('events')) { pending = null; await load(true, true); return true; }
    ctx.eventId = db.event.id || activeEventId;
    const selected = new Set(tablesForRoles(ctx.roles,true));
    const next: DB = {...db};
    for (const key of LOAD_ORDER) {
      const table = tables[key];
      if (!changed.includes(table) || !selected.has(key)) continue;
      const before = parse(markers![table]), after = parse(now[table]);
      const canDelta = key === 'audit' || (before.max && after.count >= before.count);
      // 30 s de margen: una fila escrita en una transacción larga puede tener una hora un poco anterior.
      const since = canDelta ? (key === 'audit' ? 'audit' : new Date(Date.parse(before.max) - 30000).toISOString()) : undefined;
      const incoming = await loadTable(key,ctx,next,since);
      let merged = since ? mergeRows(key,(next as any)[key],incoming) : incoming;
      // Autocontrol (owner ve todo lo del evento): si la cantidad no coincide, se recarga esa tabla.
      if (since && ctx.owner && key !== 'audit' && merged.length !== after.count) merged = await loadTable(key,ctx,next);
      (next as any)[key] = merged;
    }
    const finalDb = await finalize(next,ctx);
    if (current !== generation) return false;
    db = finalDb; markers = now; lastLoaded = Date.now();
    emit(); saveCache();
    return true;
  })();
  pending = job;
  try { return await job; } catch { return false; } finally { if (pending === job) pending = null; }
}

authStore.subscribe(() => {
  const nextIdentity = identityNow();
  if (nextIdentity === identity) return;
  const previousUser = identity.split(':')[0];
  identity=nextIdentity; generation++; lastLoaded=0; lastFull=0; markers=null;
  if (previousUser && previousUser !== nextIdentity.split(':')[0]) clearCache();
  db=empty(); status={loading:false,error:'',ready:false}; emit();
  const previous=pending;
  if (wanted) void Promise.resolve(previous).then(() => refresh(true));
});

export const remoteStore = {
  get: () => db,status: () => status,loadedAt: () => lastLoaded,bytesIn: () => bytesIn,
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  refresh,
  /** Carga si todavía no hay nada (no repite pedidos en cada componente que se monta). */
  ensure(): Promise<void> {
    wanted = true;
    if (status.ready || status.loading || pending) return pending ? pending.then(() => undefined) : Promise.resolve();
    return load(true);
  },
  /** Trae solo lo que cambió (después de guardar algo o cuando avisa el sondeo). No hace nada si ninguna pantalla usa la base entera. */
  sync,
  scope: () => scope,
  /** Claves de QR propias si llegaron hace menos de `maxAgeMs` (con my_bootstrap). */
  secrets(maxAgeMs = 60_000): Record<string,string> | null { return Date.now() - secretsAt < maxAgeMs ? secrets : null; },
};

/** Cambia el alcance a mano (pruebas o una app que se monte fuera de /panel o /staff). */
export function setScope(next: Scope) {
  if (scope === next) return;
  scope = next;
  identity = identityNow(); generation++; lastLoaded = 0; lastFull = 0; markers = null;
  db = empty(); status = {loading:false,error:'',ready:false}; emit();
}

/** Para el sondeo: true si encontró cambios. */
export async function checkForChanges(): Promise<boolean> {
  if (scope !== 'staff' || !listeners.size || !isStaffRoles(authStore.rolesSnapshot())) return false;
  return sync();
}

// ---------------------------------------------------------------------------
// Tiempo real: la base avisa qué tabla cambió y se trae solo eso al instante.
// Respaldo si el canal no está: sondeo adaptativo de 5 s con actividad; 15 s después de 2 min sin cambios;
// 30 s después de 12 min. Con el canal conectado, solo un control cada minuto por las dudas.
// Pantalla oculta: no consulta. Volver o tocar: consulta ya.
// ---------------------------------------------------------------------------
export function nextDelay(quietChecks: number, live = false): number {
  if (live) return 60000;
  return quietChecks < 24 ? 5000 : quietChecks < 64 ? 15000 : 30000;
}
if (typeof window !== 'undefined') {
  let quiet = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = (ms: number) => { if (timer) clearTimeout(timer); timer = setTimeout(tick, ms); };
  async function tick() {
    if (document.visibilityState === 'visible') {
      const changed = await checkForChanges().catch(() => false);
      quiet = changed ? 0 : quiet + 1;
    }
    schedule(nextDelay(quiet, isLive()));
  }
  const wake = () => { if (isLive()) return; const slow = nextDelay(quiet) > 5000; quiet = 0; if (slow) schedule(300); };
  // Aviso en vivo: se trae lo que cambió ya mismo (con la pestaña oculta, al volver).
  if (scope === 'staff') onChanges(null, () => { if (document.visibilityState === 'visible') { quiet = 0; void checkForChanges(); } });
  window.addEventListener('pointerdown', wake, { passive: true });
  window.addEventListener('keydown', wake);
  window.addEventListener('focus', () => { quiet = 0; schedule(100); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { quiet = 0; schedule(100); } });
  schedule(5000);
}
