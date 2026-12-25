/**
 * Datos básicos de la fecha que usan casi todas las secciones del panel (plan F5.4): la fecha y sus ajustes, tipos de
 * entrada, tandas, públicas, roles, invitaciones, la carta de la barra y los perfiles del equipo. Es una consulta chica y compartida
 * (`useQuery('refs')`), con la misma forma que el store de "toda la base", así las cuentas de `src/lib/domain`
 * (tanda activa, equipo, nombres, puesta en marcha) siguen sirviendo sin cambios. Sin compras, entradas ni billeteras:
 * esas las pide cada pantalla por su cuenta. RLS decide qué ve cada uno (las invitaciones, por ejemplo, solo el dueño).
 */
import { activeEventId } from '@/config/supabase';
import { EVENT_CONTENT } from '@/config/event';
import { select } from '@/lib/data/client';
import { useQuery, type QueryState } from '@/lib/data/query';
import { fail, ok, type DB, type Result } from '@/lib/domain/types';

export type Refs = Pick<DB, 'event' | 'settings' | 'profiles' | 'roles' | 'ticketTypes' | 'batches' | 'promoters' | 'invitations' | 'products'>;

const DEFAULT_SETTINGS: DB['settings'] = { mpFeePct: 0, reservationMinutes: 15, transferDeadlineHours: 24, qrRotationSeconds: 30, depositDueTime: '04:00' };
const camel = (row: Record<string, unknown>): any =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v]));

/** Todas las filas (de a 1000) de una consulta. */
async function all(table: string, query: string, signal?: AbortSignal): Promise<Result<Record<string, unknown>[]>> {
  const out: Record<string, unknown>[] = [];
  let from: number | null = 0;
  while (from !== null) {
    const r: Awaited<ReturnType<typeof select<Record<string, unknown>>>> = await select<Record<string, unknown>>(table, query, { from, size: 1000 }, { signal, failMessage: 'No se pudieron cargar los datos de la fecha.' });
    if (!r.ok) return r;
    out.push(...r.value.rows);
    from = r.value.next;
  }
  return ok(out);
}

/** Arma los datos básicos con las filas tal como vienen de la base (snake_case). */
export function buildRefs(raw: { event?: Record<string, unknown>; types: Record<string, unknown>[]; batches: Record<string, unknown>[]; promoters: Record<string, unknown>[];
  roles: Record<string, unknown>[]; invitations: Record<string, unknown>[]; profiles: Record<string, unknown>[]; products?: Record<string, unknown>[];
  /** Datos internos (comisión por entrada, % de Mercado Pago, objetivos): solo los reciben los dueños. */
  typePrivate?: Record<string, unknown>[]; eventPrivate?: Record<string, unknown>[] }): Refs | null {
  if (!raw.event) return null;
  const ev = camel(raw.event);
  const commission = new Map((raw.typePrivate ?? []).map((t) => [t.ticket_type_id, t.commission_pct]));
  const { event_id: _id, ...internal } = raw.eventPrivate?.[0] ?? {};
  const known = Object.fromEntries(Object.entries(internal).filter(([, v]) => v != null));
  return {
    event: { ...ev, date: ev.startsAt ?? ev.date ?? EVENT_CONTENT.startsAt },
    settings: { ...DEFAULT_SETTINGS, ...camel((raw.event.settings as Record<string, unknown>) ?? {}), ...camel(known) },
    ticketTypes: raw.types.map((t) => camel({ ...t, commission_pct: commission.get(t.id) ?? t.commission_pct ?? null })),
    batches: raw.batches.map(camel),
    promoters: raw.promoters.map(camel),
    roles: raw.roles.map(camel),
    invitations: raw.invitations.map(camel),
    profiles: raw.profiles.map(camel),
    products: (raw.products ?? []).map(camel),
  };
}

/** Perfiles de a 100 (la dirección del pedido no puede ser infinita). */
async function profilesOf(ids: string[], signal?: AbortSignal): Promise<Result<Record<string, unknown>[]>> {
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = await all('profiles', `select=*&id=in.(${ids.slice(i, i + 100).join(',')})`, signal);
    if (!r.ok) return r;
    out.push(...r.value);
  }
  return ok(out);
}

/** Las tablas internas: si la base todavía no las tiene (web nueva publicada antes que la migración), vacío. */
async function internal(table: string, query: string, signal?: AbortSignal): Promise<Result<Record<string, unknown>[]>> {
  const r = await all(table, query, signal);
  return !r.ok && r.code === 'PGRST205' ? ok([]) : r;
}

export async function fetchRefs(signal?: AbortSignal): Promise<Result<Refs>> {
  const ev = `event_id=eq.${activeEventId}`;
  const [event, types, promoters, roles, invitations, products, typePrivate, eventPrivate] = await Promise.all([
    all('events', `select=*&id=eq.${activeEventId}`, signal),
    all('ticket_types', `select=*&${ev}&order=sort_order.asc,id.asc`, signal),
    all('promoters', `select=*&${ev}&order=user_id.asc`, signal),
    all('event_roles', `select=*&${ev}&order=user_id.asc,role.asc`, signal),
    all('event_invitations', `select=*&${ev}&order=id.asc`, signal),
    all('bar_products', `select=*&${ev}&order=id.asc`, signal),
    internal('ticket_type_private', `select=ticket_type_id,commission_pct&${ev}&order=ticket_type_id.asc`, signal),
    internal('event_private', `select=*&${ev}`, signal),
  ]);
  for (const r of [event, types, promoters, roles, invitations, products, typePrivate, eventPrivate]) if (!r.ok) return r;
  const typeIds = (types as { value: Record<string, unknown>[] }).value.map((t) => String(t.id));
  const userIds = [...new Set([...(roles as { value: Record<string, unknown>[] }).value, ...(promoters as { value: Record<string, unknown>[] }).value].map((r) => String(r.user_id)))];
  const [batches, profiles] = await Promise.all([
    typeIds.length ? all('batches', `select=*&ticket_type_id=in.(${typeIds.join(',')})&order=sort_order.asc,id.asc`, signal) : Promise.resolve(ok([])),
    profilesOf(userIds, signal),
  ]);
  if (!batches.ok) return batches;
  if (!profiles.ok) return profiles;
  const refs = buildRefs({
    event: (event as { value: Record<string, unknown>[] }).value[0], types: (types as { value: Record<string, unknown>[] }).value,
    batches: batches.value, promoters: (promoters as { value: Record<string, unknown>[] }).value, roles: (roles as { value: Record<string, unknown>[] }).value,
    invitations: (invitations as { value: Record<string, unknown>[] }).value, profiles: profiles.value,
    products: (products as { value: Record<string, unknown>[] }).value,
    typePrivate: (typePrivate as { value: Record<string, unknown>[] }).value, eventPrivate: (eventPrivate as { value: Record<string, unknown>[] }).value,
  });
  return refs ? ok(refs) : fail('No encontramos la fecha.');
}

/** Para las cuentas de `src/lib/domain`, que reciben la base entera: lo que no está en los datos básicos va vacío. */
export function asDB(r: Refs): DB {
  return { version: 1, orders: [], tickets: [], wallets: [], barSales: [], blacklist: [], audit: [], ...r };
}

export const REFS_TABLES = ['events', 'ticket_types', 'batches', 'promoters', 'event_roles', 'event_invitations', 'profiles', 'bar_products'];

/** Solo la fecha (para quien no es del equipo, como el invitado: sus datos vienen de guest_view). */
export async function fetchEventOnly(signal?: AbortSignal): Promise<Result<Refs>> {
  const r = await all('events', `select=*&id=eq.${activeEventId}`, signal);
  if (!r.ok) return r;
  const refs = buildRefs({ event: r.value[0], types: [], batches: [], promoters: [], roles: [], invitations: [], profiles: [] });
  return refs ? ok(refs) : fail('No encontramos la fecha.');
}

/**
 * Los datos básicos de la fecha (se guardan en el dispositivo: al volver al panel aparecen al instante).
 * `mode`: 'event' trae solo la fecha (invitado); 'off' no pide nada (todavía no se sabe quién es).
 */
export function useRefs(mode: 'full' | 'event' | 'off' = 'full'): QueryState<Refs> & { refetch: () => Promise<void> } {
  // Vale 1 minuto al cambiar de sección: los cambios llegan por el canal en vivo (y de respaldo, cada minuto) y al volver a la ventana.
  return useQuery(mode === 'off' ? null : mode === 'event' ? 'refs-fecha' : 'refs', (signal) => (mode === 'event' ? fetchEventOnly(signal) : fetchRefs(signal)),
    { tables: mode === 'event' ? ['events'] : REFS_TABLES, persist: true, fallbackMs: 60_000, staleMs: 60_000, refetchOnFocus: true });
}

/** La fecha y hora de la fiesta (mientras cargan los datos básicos, la del contenido de la web, como hacía el store). */
export function useEventDate(): string {
  return useRefs().data?.event.date ?? EVENT_CONTENT.startsAt;
}
