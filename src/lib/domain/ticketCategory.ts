import type { Batch, TicketType } from './types';

export type TicketCategory = 'catalogo' | 'vendidas_web' | 'vendidas_fuera';

/** Una reserva no es una venta; la marca externa no inventa unidades vendidas en la web. */
export function ticketCategory(type: TicketType, batches: Batch[]): TicketCategory {
  if (type.soldOutside) return 'vendidas_fuera';
  const withQuota = batches.filter(b => b.quota > 0);
  return withQuota.length > 0 && withQuota.every(b => b.sold >= b.quota) ? 'vendidas_web' : 'catalogo';
}
