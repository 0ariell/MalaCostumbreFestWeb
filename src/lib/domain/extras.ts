import { activeBatch, available, batchesOf, entryClosed, openBatches, unitFee, unitPrice } from './batches';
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

export interface CartItem { t: TicketType; q: number }
/** Lo que se lleva sí o sí una compra de cada adicional: lo suelto y lo que trae cada entrada (si hay para elegir, todavía no se sabe cuál). */
function extrasTaken(db: DB, items: CartItem[]): Map<string, number> {
  const taken = new Map<string, number>();
  const add = (id: string, n: number) => taken.set(id, (taken.get(id) ?? 0) + n);
  for (const { t, q } of items) {
    if (isExtra(t)) add(t.id, q);
    else for (const r of rulesOf(t)) { const o = optionsOf(db, r); if (o.length === 1) add(o[0]!.t.id, needOf(r, t, q)); }
  }
  return taken;
}
const stockOf = (db: DB, id: string) => openBatches(db, id).reduce((a, b) => a + available(b), 0);

/**
 * Cuántas unidades alcanzan con el stock de los adicionales, contando lo que ya se llevan las otras cosas de la compra
 * (`others`): 8 VIP con vaso y 5 vasos sueltos no entran en 10 vasos. Lo último lo decide la base.
 */
export function choiceLimit(db: DB, t: TicketType, others: CartItem[] = []): number {
  const taken = extrasTaken(db, others);
  if (isExtra(t)) return taken.has(t.id) ? Math.max(0, stockOf(db, t.id) - taken.get(t.id)!) : Infinity;
  const own = extrasTaken(db, [{ t, q: 1 }]);
  return Math.min(Infinity, ...rulesOf(t).map((r) => {
    const o = optionsOf(db, r), left = o.reduce((a, x) => a + Math.max(0, x.left - (taken.get(x.t.id) ?? 0)), 0);
    // Dos reglas pueden pedir el mismo adicional: se cuentan juntas.
    return Math.floor(left / (o.length === 1 ? own.get(o[0]!.t.id)! : needOf(r, t, 1)));
  }));
}

/**
 * Cuántos links de regalo entran, con la misma regla que la base (`private.hold_places`): cada link necesita su lugar entero en una
 * sola tanda, y lo que lleva la entrada también. No importa si la tanda ya abrió o cerró su venta: solo que todavía se pueda entrar.
 */
export function giftRoom(db: DB, t: TicketType, quantity: number, batchId = '', now = new Date()): number {
  const links = (id: string, each: number, batch = '') => batchesOf(db, id).filter((b) => (!batch || b.id === batch) && !entryClosed(db, b, now))
    .reduce((a, b) => a + Math.floor(available(b) / each), 0);
  const own = [...extrasTaken(db, [{ t, q: quantity }])].map(([id, n]) => links(id, n));
  return Math.min(links(t.id, quantity, batchId), ...own);
}

/** El adicional que la compra ya se llevó entero (o de más): para explicar por qué no se puede sumar otro. */
export function usedUp(db: DB, items: CartItem[]): { name: string; stock: number; taken: number } | null {
  for (const [id, n] of extrasTaken(db, items)) {
    const stock = stockOf(db, id), t = db.ticketTypes.find((x) => x.id === id);
    if (t && n > 0 && n >= stock) return { name: t.name, stock, taken: n };
  }
  return null;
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
