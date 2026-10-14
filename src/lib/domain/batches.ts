import type { Batch, DB, TicketType } from './types';

export const available = (b: Batch) => Math.max(0, b.quota - b.sold - b.reserved);

export function batchesOf(db: DB, typeId: string): Batch[] {
  return db.batches.filter((b) => b.ticketTypeId === typeId).sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Tanda activa de un tipo: la primera (por orden) que está abierta por fecha y tiene lugar.
 * Cuando una se agota o cierra, la siguiente pasa a ser la activa sola.
 */
export function activeBatch(db: DB, typeId: string, now = new Date()): Batch | undefined {
  return batchesOf(db, typeId).find((b) => {
    if (available(b) <= 0) return false;
    if (b.opensAt && new Date(b.opensAt) > now) return false;
    if (b.closesAt && new Date(b.closesAt) < now) return false;
    return true;
  });
}

export type BatchState = 'agotada' | 'activa' | 'proxima' | 'cerrada';

export function batchState(db: DB, b: Batch, now = new Date()): BatchState {
  const active = activeBatch(db, b.ticketTypeId, now);
  if (active?.id === b.id) return 'activa';
  if (available(b) <= 0 && b.quota > 0) return 'agotada';
  if (active && b.sortOrder > active.sortOrder) return 'proxima';
  return 'cerrada';
}

export function typesSorted(db: DB): TicketType[] {
  return [...db.ticketTypes].sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Personas vendidas (no unidades): una mesa x6 cuenta 6. */
export function peopleSold(db: DB): number {
  return db.tickets.filter((t) => t.status !== 'anulada').length;
}

export function peopleCapacity(db: DB): number {
  return db.ticketTypes.reduce(
    (acc, t) => acc + batchesOf(db, t.id).reduce((a, b) => a + b.quota, 0) * t.peoplePerUnit,
    0,
  );
}

/** Plan 14: lo que se vende en la web (ni oculto ni "solo para regalar"). */
export const isSellable = (t: TicketType) => t.active !== false && t.sellable !== false;
export function sellableTypes(db: DB): TicketType[] {
  return typesSorted(db).filter(isSellable);
}
/** Precio que se cobra por unidad (las tandas gratis no se cobran). */
export const unitPrice = (b: Batch) => (b.free ? 0 : b.price);
export const unitFee = (b: Batch) => (b.free ? 0 : b.serviceFee);
/** Consumición incluida por unidad (la de la tanda, o la del tipo de entrada). */
export const unitCredit = (t: TicketType, b?: Batch) => (b?.barCredit ?? null) ?? t.barCredit;
