import { activeBatch, available, openBatches, unitFee, unitPrice } from './batches';
import type { Batch, ChoiceRule, DB, TicketType } from './types';

/**
 * Adicionales (decisión 023): lo que se vende en la fiesta y no es una entrada (bus, estacionamiento, vaso, remera…).
 * No ocupan aforo, no suman premios y no pasan la puerta. Lo único que cambia entre clases es dónde se controla su QR.
 */
export const isExtra = (t: Pick<TicketType, 'sector'>) => t.sector === 'extra';

// ─── Elecciones: lo que hay que elegir sí o sí con una entrada ───────────────

export interface Option { t: TicketType; b: Batch | undefined; left: number; price: number }

export const rulesOf = (t: Pick<TicketType, 'choices'>): ChoiceRule[] => (Array.isArray(t.choices) ? t.choices : []);
/** Cuántos hay que elegir en total para `qty` entradas. */
export const needOf = (r: ChoiceRule, t: Pick<TicketType, 'peoplePerUnit'>, qty: number) => qty * r.pick * (r.per === 'persona' ? Math.max(1, t.peoplePerUnit) : 1);

export function optionsOf(db: DB, r: ChoiceRule): Option[] {
  return r.options.flatMap((id) => {
    const t = db.ticketTypes.find((x) => x.id === id && isExtra(x) && !x.archivedAt && x.active !== false);
    if (!t) return [];
    const b = activeBatch(db, id);
    // Incluido: cuenta todo lo abierto (la base completa con la tanda que sigue). Aparte: solo la activa, porque la otra tiene otro precio.
    const left = !b ? 0 : r.included ? openBatches(db, id).reduce((a, x) => a + available(x), 0) : available(b);
    return [{ t, b, left, price: b ? unitPrice(b) + unitFee(b) : 0 }];
  });
}

/** Cuántas entradas alcanzan a tener lo que piden (sin contar lo que ya se llevó otra entrada: eso lo frena la base). */
export function choiceLimit(db: DB, t: TicketType): number {
  return Math.min(Infinity, ...rulesOf(t).map((r) => Math.floor(optionsOf(db, r).reduce((a, o) => a + o.left, 0) / needOf(r, t, 1))));
}

/** Lo mínimo que suma cada entrada por sus elecciones pagas, y si puede costar más según qué se elija. */
export function choiceCost(db: DB, t: TicketType): { min: number; varies: boolean } {
  let min = 0, varies = false;
  for (const r of rulesOf(t)) {
    if (r.included) continue;
    const prices = optionsOf(db, r).filter((o) => o.left > 0).map((o) => o.price);
    if (!prices.length) continue;
    const low = Math.min(...prices);
    min += low * needOf(r, t, 1);
    varies ||= prices.some((p) => p !== low);
  }
  return { min, varies };
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} o ${names.at(-1)}`);
/** "Remera, Pantalón o Gorra": nombres de las opciones, para una línea. */
export const optionNames = (db: DB, r: ChoiceRule) => list(optionsOf(db, r).map((o) => o.t.name));
