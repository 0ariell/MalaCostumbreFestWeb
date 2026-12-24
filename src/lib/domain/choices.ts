import { unitFee, unitPrice } from './batches';
import { isExtra, needOf, optionsOf, rulesOf, type Option } from './extras';
import type { ChoiceRule, DB, ID, TicketType } from './types';

/** Las elecciones de una compra (decisión 023). Aparte de `extras.ts` porque solo las usa el pago. */

/** Lo elegido: entrada → regla → adicional → cantidad. */
export type Picks = Record<ID, Record<string, Record<ID, number>>>;

export interface ChoiceLine { rule: ChoiceRule; type: TicketType; need: number; options: Option[]; picked: Record<ID, number>; got: number; missing: number; auto: boolean }

/**
 * Las elecciones de una compra, con lo elegido ya emprolijado: se olvida lo que no es de la regla y lo que sobra
 * (bajó la cantidad de entradas) y, si hay una sola opción, se completa sola. El stock es uno: lo que ya se llevó suelto u
 * otra elección se descuenta antes de ofrecerlo.
 */
export function choiceLines(db: DB, items: { t: TicketType; q: number }[], picks: Picks): ChoiceLine[] {
  const taken = new Map<ID, number>(items.filter((i) => isExtra(i.t)).map((i) => [i.t.id, i.q]));
  return items.filter((i) => i.q > 0).flatMap(({ t, q }) => rulesOf(t).map((rule) => {
    const need = needOf(rule, t, q), options = optionsOf(db, rule).map((o) => ({ ...o, left: Math.max(0, o.left - (taken.get(o.t.id) ?? 0)) })), auto = options.length === 1;
    const saved = picks[t.id]?.[rule.id] ?? {};
    const picked: Record<ID, number> = {};
    let got = 0;
    for (const o of options) {
      const n = auto ? Math.min(need, o.left) : Math.max(0, Math.min(Math.trunc(Number(saved[o.t.id]) || 0), need - got, o.left));
      if (n > 0) { picked[o.t.id] = n; got += n; taken.set(o.t.id, (taken.get(o.t.id) ?? 0) + n); }
    }
    return { rule, type: t, need, options, picked, got, missing: need - got, auto };
  }));
}

/** Cambia una cantidad elegida. Con una sola unidad a elegir, tocar otra opción la reemplaza. */
export function setPick(picks: Picks, l: ChoiceLine, option: ID, n: number): Picks {
  const next = l.need === 1 ? (n > 0 ? { [option]: 1 } : {}) : { ...l.picked, [option]: Math.max(0, n) };
  return { ...picks, [l.type.id]: { ...picks[l.type.id], [l.rule.id]: next } };
}

/** Lo que suman las elecciones pagas, sin y con cargo de servicio. */
export function choiceTotal(lines: ChoiceLine[]): { price: number; fees: number } {
  let price = 0, fees = 0;
  for (const l of lines) if (!l.rule.included) for (const o of l.options) {
    const n = l.picked[o.t.id] ?? 0;
    if (n && o.b) { price += n * unitPrice(o.b); fees += n * unitFee(o.b); }
  }
  return { price, fees };
}

/** Pedido al servidor: cada entrada viaja con lo que se eligió para ella. */
export function toOrderItems(items: { t: TicketType; q: number }[], lines: ChoiceLine[]) {
  return items.map((i) => {
    const choices = lines.filter((l) => l.type.id === i.t.id && !l.auto).flatMap((l) => Object.entries(l.picked).map(([ticketTypeId, quantity]) => ({ rule: l.rule.id, ticketTypeId, quantity })));
    return { ticketTypeId: i.t.id, quantity: i.q, ...(choices.length ? { choices } : {}) };
  });
}
