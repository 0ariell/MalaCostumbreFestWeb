import type { DB } from './types';

/**
 * Caja de efectivo (docs/sistema.md §5).
 *   venta      (+) la pública cobra en efectivo → le debe esa plata a su organizador
 *   rendicion  (−) la pública le entrega la plata al organizador
 *   entrega        el organizador le entrega al owner: marca rendiciones como conciliadas
 */

export interface PromoterCash {
  sold: number;
  rendered: number;
  /** Lo que la pública tiene en mano y todavía no rindió. */
  owed: number;
}

export function promoterCash(db: DB, promoterId: string): PromoterCash {
  const mine = db.cash.filter((c) => c.promoterId === promoterId);
  // Los ajustes (anulaciones de ventas en efectivo) son negativos y restan de lo vendido.
  const sold = mine.filter((c) => c.kind === 'venta' || c.kind === 'ajuste').reduce((a, c) => a + c.amount, 0);
  const rendered = mine.filter((c) => c.kind === 'rendicion').reduce((a, c) => a + c.amount, 0);
  return { sold, rendered, owed: sold - rendered };
}

/** Rendiciones que el organizador recibió y todavía no entregó al owner. */
export function organizerHolding(db: DB, organizerId: string): number {
  return db.cash
    .filter((c) => c.kind === 'rendicion' && c.organizerId === organizerId && !c.reconciled)
    .reduce((a, c) => a + c.amount, 0);
}

export function canSellCash(db: DB, promoterId: string, amount: number): boolean {
  const p = db.promoters.find((x) => x.userId === promoterId);
  if (!p) return false;
  return promoterCash(db, promoterId).owed + amount <= p.cashLimit;
}

export interface CashSummary {
  inStreet: number;
  withOrganizers: number;
  reconciled: number;
}

export function cashSummary(db: DB): CashSummary {
  const inStreet = db.promoters.reduce((a, p) => a + Math.max(0, promoterCash(db, p.userId).owed), 0);
  const rend = db.cash.filter((c) => c.kind === 'rendicion');
  return {
    inStreet,
    withOrganizers: rend.filter((c) => !c.reconciled).reduce((a, c) => a + c.amount, 0),
    reconciled: rend.filter((c) => c.reconciled).reduce((a, c) => a + c.amount, 0),
  };
}
