import type { DB, Role } from '@/lib/domain/types';
import { EVENT_CONTENT } from '@/config/event';
import { supabaseUrl, supabaseKey, activeEventId } from '@/config/supabase';
import { auth, authStore } from '../auth';

export function camelRow(row: Record<string, any>): any {
  return Object.fromEntries(Object.entries(row).map(([k,v]) => [k.replace(/_([a-z])/g, (_,c) => c.toUpperCase()),v]));
}
const empty = (): DB => ({
  version:1,event:{id:'',name:EVENT_CONTENT.name,date:EVENT_CONTENT.startsAt,venue:EVENT_CONTENT.venue,address:EVENT_CONTENT.address,doorsOpen:EVENT_CONTENT.doors,minAge:18,capacity:0,status:'borrador'},
  profiles:[],roles:[],ticketTypes:[],batches:[],promoters:[],orders:[],tickets:[],wallets:[],walletTxns:[],guests:[],checkins:[],cash:[],products:[],barSales:[],rules:[],coupons:[],blacklist:[],audit:[],
  settings:{mpFeePct:0,reservationMinutes:15,transferDeadlineHours:24,qrRotationSeconds:30},
});
const tables = {profiles:'profiles',roles:'event_roles',ticketTypes:'ticket_types',batches:'batches',promoters:'promoters',orders:'orders',tickets:'tickets',wallets:'wallets',walletTxns:'wallet_txns',guests:'guest_list',checkins:'checkins',cash:'cash_ledger',products:'bar_products',barSales:'bar_sales',rules:'commission_rules',coupons:'coupons',blacklist:'blacklist',audit:'audit_log'} as const;
type TableKey = keyof typeof tables;
export function tablesForRoles(roles: Role[],signedIn: boolean): TableKey[] {
  if (!signedIn) return ['ticketTypes','batches'];
  if (roles.includes('owner')) return Object.keys(tables) as TableKey[];
  const selected = new Set<TableKey>(['profiles','ticketTypes','batches','orders','tickets','wallets']);
  if (roles.some(r => r === 'rrpp' || r === 'organizador')) {
    for (const key of ['roles','promoters','guests','cash','rules','coupons'] as TableKey[]) selected.add(key);
  }
  if (roles.includes('barra')) { selected.add('products'); selected.add('barSales'); }
  return [...selected];
}
let db = empty();
let status = {loading:false,error:'',ready:false};
const listeners = new Set<() => void>();
let pending: Promise<void> | null = null;
let generation = 0;
let identity = ':';
let lastLoaded = 0;
/** Última versión de datos vista (ver checkForChanges). */
let lastVersion: string | null = null;
function emit() { listeners.forEach(fn => fn()); }
const orderBy: Record<string,string> = {event_roles:'user_id.asc,event_id.asc,role.asc',promoters:'user_id.asc,event_id.asc',blacklist:'event_id.asc,dni.asc',order_items:'order_id.asc,batch_id.asc'};
async function rows(table: string,token: string | null,filters: Record<string,string> = {}): Promise<any[]> {
  const result: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const query = new URLSearchParams({select:'*',limit:'500',offset:String(offset),order:orderBy[table] || 'id.asc',...filters});
    const response = await fetch(`${supabaseUrl}/rest/v1/${table}?${query}`,{
      headers:{apikey:supabaseKey,...(token ? {Authorization:`Bearer ${token}`} : {})},signal:AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(response.status === 404 ? 'El sistema está en preparación. Todavía falta configurar la base de datos.' : 'No pudimos cargar los datos. Intentá nuevamente.');
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('No pudimos leer la respuesta del sistema.');
    result.push(...page.map(camelRow));
    if (page.length < 500) return result;
  }
}
async function relatedRows(table: string,column: string,ids: string[],token: string | null): Promise<any[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  const result: any[] = [];
  for (let i=0; i<unique.length; i+=100) {
    result.push(...await rows(table,token,{[column]:`in.(${unique.slice(i,i+100).join(',')})`}));
  }
  return result;
}
let again = false;
async function refresh(force = false): Promise<void> {
  // Si ya hay una carga en curso y piden datos frescos (por ejemplo, después de guardar),
  // se encadena otra al terminar: la que está en curso pudo haber leído antes del cambio.
  if (pending) {
    if (force) again = true;
    return pending.then(() => { if (again) { again = false; return refresh(true); } });
  }
  if (!force && Date.now()-lastLoaded < 30000) return;
  const current = generation;
  status = {...status,loading:true,error:''}; emit();
  pending = (async () => {
    try {
      await auth.bootstrap();
      const token = await auth.accessToken();
      if (current !== generation) return;
      const roles = authStore.rolesSnapshot();
      const userId = authStore.snapshot()?.id;
      // Versión ANTES de leer: si alguien cambia algo mientras se lee, el próximo chequeo lo detecta.
      const versionAtLoad = token && roles.some((r) => r !== 'cliente') ? await fetchVersion(token) : null;
      const [event] = await rows('events',token,{id:`eq.${activeEventId}`});
      // Evento en borrador: para el público no es un error, es "la venta abre pronto".
      if (!event) {
        if (current !== generation) return;
        db=empty(); status={loading:false,error:'',ready:true}; lastLoaded=Date.now(); if (versionAtLoad !== null) lastVersion=versionAtLoad;
        return;
      }
      const next = empty();
      next.event = {...event,date:event.startsAt};
      next.settings = {...next.settings,...camelRow(event.settings || {})};
      const selected = tablesForRoles(roles,!!token);
      const owner = roles.includes('owner');
      const customer = !roles.some(r => ['owner','organizador','rrpp','puerta','barra'].includes(r));
      // Catalog and parent records first; dependents are restricted to these IDs.
      await Promise.all(selected.filter(key => !['batches','wallets','walletTxns'].includes(key)).map(async key => {
        const filters: Record<string,string> = key === 'profiles' ? {} : {event_id:`eq.${event.id}`};
        if (customer && userId) {
          if (key === 'profiles') filters.id=`eq.${userId}`;
          if (key === 'orders') filters.buyer_id=`eq.${userId}`;
          if (key === 'tickets') filters.owner_id=`eq.${userId}`;
        }
        // RLS sigue siendo la autoridad, también para el alcance del staff.
        (next as any)[key] = await rows(tables[key],token,filters);
      }));
      next.batches = await relatedRows('batches','ticket_type_id',next.ticketTypes.map(t => t.id),token);
      if (token) {
        next.wallets = owner ? await rows('wallets',token,{event_id:`eq.${event.id}`}) : await relatedRows('wallets','id',next.tickets.map(t => t.walletId || ''),token);
        if (owner) next.walletTxns = await relatedRows('wallet_txns','wallet_id',next.wallets.map(w => w.id),token);
        const items = await relatedRows('order_items','order_id',next.orders.map(o => o.id),token);
        const itemsByOrder = new Map<string,any[]>();
        for (const item of items) { const group=itemsByOrder.get(item.orderId) || []; group.push(item); itemsByOrder.set(item.orderId,group); }
        next.orders = next.orders.map(o => ({...o,items:itemsByOrder.get(o.id) || []}));
        next.tickets = next.tickets.map(t => ({...t,qrSecret:''}));
        const names = new Map(next.profiles.map(p => [p.id,p.name]));
        next.audit = next.audit.map(a => ({...a,id:String(a.id),actorName:names.get(a.actorId) || 'Usuario',detail:JSON.stringify(a.detail)}));
      }
      if (current !== generation) return;
      db=next; status={loading:false,error:'',ready:true}; lastLoaded=Date.now(); if (versionAtLoad !== null) lastVersion=versionAtLoad;
    } catch (error) {
      if (current !== generation) return;
      db=empty(); status={loading:false,error:error instanceof Error ? error.message : 'No pudimos cargar los datos.',ready:false}; lastLoaded=Date.now();
    } finally { pending=null; emit(); }
  })();
  return pending;
}
authStore.subscribe(() => {
  const nextIdentity = `${authStore.snapshot()?.id || ''}:${[...authStore.rolesSnapshot()].sort().join(',')}`;
  if (nextIdentity === identity) return;
  identity=nextIdentity; generation++; lastLoaded=0; lastVersion=null;
  db=empty(); status={loading:false,error:'',ready:false}; emit();
  const previous=pending;
  void Promise.resolve(previous).then(() => refresh(true));
});
export const remoteStore = {
  get: () => db,status: () => status,loadedAt: () => lastLoaded,
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },refresh,
};
/**
 * Sincronización entre dispositivos (dos dueños, organizador y públicas):
 * cada 5 s, con la pantalla visible, se pide a la base un número de versión
 * (public.data_version: una consulta mínima). Si cambió, se recargan los datos.
 * Lo que hace un dueño le aparece al otro en segundos, sin recargar la página.
 */
let checking = false;
const isStaff = () => authStore.rolesSnapshot().some((r) => r !== 'cliente');
async function fetchVersion(token: string): Promise<string | null> {
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/data_version`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_event: activeEventId }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? String(await response.json()) : null;
  } catch { return null; }
}
export async function checkForChanges(): Promise<boolean> {
  if (checking || pending || !listeners.size || !isStaff()) return false;
  checking = true;
  try {
    const token = await auth.accessToken();
    if (!token) return false;
    const version = await fetchVersion(token);
    if (version === null) return false;
    // lastVersion se toma al cargar los datos: cualquier cambio posterior se detecta.
    const changed = version !== lastVersion;
    if (changed) await refresh(true);
    return changed;
  } finally { checking = false; }
}
export const SYNC_EVERY_MS = 5000;
if (typeof window !== 'undefined') {
  window.addEventListener('focus',() => { if (listeners.size) void refresh(); void checkForChanges(); });
  document.addEventListener('visibilitychange',() => { if (document.visibilityState === 'visible') void checkForChanges(); });
  window.setInterval(() => { if (document.visibilityState === 'visible') void checkForChanges(); },SYNC_EVERY_MS);
}
