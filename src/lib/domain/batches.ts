import { sandboxEventId } from '@/config/supabase';
import type { Batch, DB, TicketType } from './types';

export const available = (b: Batch) => Math.max(0, b.quota - b.sold - b.reserved);

/** El tope es uno solo por persona (maxPerOrder del tipo); el owner no lo tiene, el inventario sigue siendo real. Las tandas gratis viejas pueden tener un tope propio menor. */
export function purchaseLimit(t: TicketType, b: Batch, owner = false): number {
  return owner ? available(b) : Math.min(available(b), t.maxPerOrder, b.free && b.maxPerDni ? b.maxPerDni : Infinity);
}

export function batchesOf(db: DB, typeId: string): Batch[] {
  return db.batches.filter((b) => b.ticketTypeId === typeId).sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Tanda activa de un tipo: la primera (por orden) que está abierta por fecha y tiene lugar.
 * Cuando una se agota o cierra, la siguiente pasa a ser la activa sola.
 */
export function activeBatch(db: DB, typeId: string, now = new Date()): Batch | undefined {
  // Mesa vendida por fuera de la web: no tiene tanda a la venta.
  if (db.ticketTypes.find((t) => t.id === typeId)?.soldOutside) return undefined;
  return openBatches(db, typeId, now)[0];
}
/** Tandas abiertas por fecha y con lugar, en orden: la primera es la activa; con las que siguen la base completa si no alcanza. */
export const openBatches = (db: DB, typeId: string, now = new Date()): Batch[] => batchesOf(db, typeId).filter((b) =>
  available(b) > 0 && !(b.opensAt && new Date(b.opensAt) > now) && !saleOver(db, b, now));

const DAY = 864e5, AR = 3 * 36e5;
/** Hasta cuándo entra una tanda con hora límite: la misma cuenta que la base (`private.night_deadline`), en hora argentina. */
export function entryDeadline(startsAt: string, hhmm: string): number {
  const local = Date.parse(startsAt) - AR, [h, m] = hhmm.split(':').map(Number);
  const at = Math.floor(local / DAY) * DAY + ((h ?? 0) * 60 + (m ?? 0)) * 6e4;
  return (at <= local ? at + DAY : at) + AR;
}
/** Pasó la hora límite para entrar con esta tanda (en la fiesta de prueba no se mira). */
export const entryClosed = (db: DB, b: Batch, now = new Date()) =>
  !!(b.entryUntil && db.event?.date && db.event.id !== sandboxEventId && entryDeadline(db.event.date, b.entryUntil) <= now.getTime());
/** Ya no se vende: pasó su hora de cierre o la hora límite para entrar con ella (no sirve de nada comprarla). */
const saleOver = (db: DB, b: Batch, now: Date) => !!(b.closesAt && new Date(b.closesAt) <= now) || entryClosed(db, b, now);

type BatchState = 'agotada' | 'activa' | 'proxima' | 'cerrada';

export function batchState(db: DB, b: Batch, now = new Date()): BatchState {
  const active = activeBatch(db, b.ticketTypeId, now);
  if (active?.id === b.id) return 'activa';
  if (available(b) <= 0 && b.quota > 0) return 'agotada';
  if (saleOver(db, b, now)) return 'cerrada';
  if (b.opensAt && new Date(b.opensAt) > now) return 'proxima';
  if (active && b.sortOrder > active.sortOrder) return 'proxima';
  return 'cerrada';
}

export function typesSorted(db: DB): TicketType[] {
  return [...db.ticketTypes].sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Personas vendidas (no unidades): una mesa x6 cuenta 6. Los adicionales (bus, vaso…) no son personas en la fiesta. */
export function peopleSold(db: DB): number {
  const extras = new Set(db.ticketTypes.filter((t) => t.sector === 'extra').map((t) => t.id));
  return db.tickets.filter((t) => t.status !== 'anulada' && !extras.has(t.ticketTypeId)).length;
}

/** Plan 14: lo que se vende en la web (ni oculto ni "solo para regalar"). */
export const isSellable = (t: TicketType) => !t.archivedAt && t.active !== false && t.sellable !== false;
export function sellableTypes(db: DB): TicketType[] {
  return typesSorted(db).filter(isSellable);
}
/** Precio que se cobra por unidad (las tandas gratis no se cobran). */
export const unitPrice = (b: Batch) => (b.free ? 0 : b.price);
export const unitFee = (b: Batch) => (b.free ? 0 : b.serviceFee);
/**
 * Precio final (con cargo) que tenía algo ya vendido: el de la última tanda que vendió;
 * si no vendió ninguna (mesa vendida por fuera), el de la primera tanda.
 */
export function soldPrice(batches: Batch[]): number | undefined {
  const sorted = [...batches].sort((a, b) => a.sortOrder - b.sortOrder);
  const b = sorted.filter((x) => x.sold > 0).at(-1) ?? sorted[0];
  return b ? unitPrice(b) + unitFee(b) : undefined;
}
/** Consumición incluida por unidad (la de la tanda, o la del tipo de entrada). */
export const unitCredit = (t: TicketType, b?: Batch) => (b?.barCredit ?? null) ?? t.barCredit;

/**
 * Estado que el panel muestra de una entrada. Solo la describe: no cambia ninguna regla de venta.
 * Antes se decía "Agotada" siempre que no hubiera tanda activa, aunque hubiera una próxima,
 * estuviera cerrada por fecha o la entrada estuviera oculta.
 */
export type TypeState = 'en_venta' | 'proxima' | 'agotada' | 'cerrada' | 'oculta' | 'por_fuera' | 'reservada' | 'sin_tandas';

export function typeState(db: DB, t: TicketType, now = new Date()): TypeState {
  if (t.soldOutside) return 'por_fuera';
  const batches = batchesOf(db, t.id);
  if (!batches.length) return 'sin_tandas';
  if (t.active === false) return 'oculta';
  if (activeBatch(db, t.id, now)) return 'en_venta';
  if (batches.some((b) => available(b) > 0 && b.opensAt && new Date(b.opensAt) > now)) return 'proxima';
  // Lo que queda está reservado por compras sin pagar (una mesa esperando el pago): todavía no está vendida.
  if (batches.some((b) => b.reserved > 0 && b.sold < b.quota) && batches.every((b) => available(b) <= 0)) return 'reservada';
  if (batches.every((b) => available(b) <= 0)) return 'agotada';
  return 'cerrada';
}

/** Línea automática con las reglas de la tanda (consumo, hora límite, tope por persona). */
export function batchRules(t: TicketType, b: Batch, fmt: (n: number) => string): string {
  const credit = unitCredit(t, b);
  return [
    credit > 0 ? `Incluye ${fmt(credit)} para la barra` : '',
    b.entryUntil ? `Entrás hasta las ${b.entryUntil}` : '',
    b.maxPerDni === 1 ? 'Una por persona' : b.maxPerDni ? `Hasta ${b.maxPerDni} por persona` : '',
  ].filter(Boolean).join(' · ');
}
