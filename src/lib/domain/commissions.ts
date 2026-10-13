import type { CommissionRule, DB, Order, OrderItem } from './types';

/**
 * Motor de comisiones genérico (docs/sistema.md §4).
 *
 * - Para cada ítem vendido se elige la regla activa MÁS ESPECÍFICA que aplique
 *   (pública > tanda > tipo de entrada > evento) y que coincida con el canal.
 * - Los escalones se definen por cantidad de personas vendidas por el beneficiario
 *   y el escalón alcanzado se aplica a TODAS sus ventas (no es marginal).
 * - Si la regla exige ingreso, solo comisiona la parte de la orden que entró.
 * - Las ventas sin pública y las órdenes no pagadas no comisionan.
 */

type Beneficiary = CommissionRule['beneficiary'];

function specificity(r: CommissionRule): number {
  return (r.promoterId ? 4 : 0) + (r.batchId ? 2 : 0) + (r.ticketTypeId ? 1 : 0);
}

export function pickRule(
  rules: CommissionRule[],
  beneficiary: Beneficiary,
  order: Order,
  item: OrderItem,
  promoterId: string,
): CommissionRule | undefined {
  const channel = order.channel === 'online' ? 'online' : 'efectivo';
  return rules
    .filter(
      (r) =>
        r.active &&
        r.beneficiary === beneficiary &&
        (r.appliesTo === 'ambas' || r.appliesTo === channel) &&
        (!r.promoterId || r.promoterId === promoterId) &&
        (!r.batchId || r.batchId === item.batchId) &&
        (!r.ticketTypeId || r.ticketTypeId === item.ticketTypeId),
    )
    .sort((a, b) => specificity(b) - specificity(a))[0];
}

export function tierValue(rule: CommissionRule, count: number): number {
  const tiers = [...rule.tiers].sort((a, b) => a.from - b.from);
  let v = tiers[0]?.value ?? 0;
  for (const t of tiers) if (count >= t.from) v = t.value;
  return v;
}

export interface CommissionLine {
  orderId: string;
  ruleName: string;
  base: number;
  rate: string;
  amount: number;
}

export interface CommissionResult {
  people: number;
  revenue: number;
  commission: number;
  lines: CommissionLine[];
}

function peopleIn(db: DB, item: OrderItem) {
  const t = db.ticketTypes.find((x) => x.id === item.ticketTypeId);
  return item.quantity * (t?.peoplePerUnit ?? 1);
}

function calc(db: DB, orders: Order[], beneficiary: Beneficiary, promoterOf: (o: Order) => string): CommissionResult {
  const paid = orders.filter((o) => o.status === 'pagada');
  const people = paid.reduce((a, o) => a + o.items.reduce((x, i) => x + peopleIn(db, i), 0), 0);
  const revenue = paid.reduce((a, o) => a + o.subtotal, 0);
  const lines: CommissionLine[] = [];
  for (const o of paid) {
    for (const item of o.items) {
      const rule = pickRule(db.rules, beneficiary, o, item, promoterOf(o));
      if (!rule) continue;
      const value = tierValue(rule, people);
      let base = item.unitPrice * item.quantity;
      let units = item.quantity;
      if (rule.requiresCheckIn) {
        const tks = db.tickets.filter((t) => t.orderId === o.id && t.batchId === item.batchId);
        const used = tks.filter((t) => t.status === 'usada').length;
        const ratio = tks.length ? used / tks.length : 0;
        base = Math.round(base * ratio);
        units = units * ratio;
      }
      const amount = rule.calc === 'porcentaje' ? Math.round((base * value) / 100) : Math.round(units * value);
      if (amount > 0)
        lines.push({
          orderId: o.id,
          ruleName: rule.name,
          base,
          rate: rule.calc === 'porcentaje' ? `${value}%` : `$${value}/u`,
          amount,
        });
    }
  }
  return { people, revenue, commission: lines.reduce((a, l) => a + l.amount, 0), lines };
}

export function promoterCommission(db: DB, promoterId: string): CommissionResult {
  return calc(db, db.orders.filter((o) => o.promoterId === promoterId), 'rrpp', () => promoterId);
}

export function teamOf(db: DB, organizerId: string): string[] {
  return db.roles
    .filter((r) => r.role === 'rrpp' && r.parentId === organizerId)
    .map((r) => r.userId);
}

/** Comisión del organizador sobre lo que vende su equipo (incluye lo que vende él mismo). */
export function organizerCommission(db: DB, organizerId: string): CommissionResult {
  const team = new Set([...teamOf(db, organizerId), organizerId]);
  return calc(
    db,
    db.orders.filter((o) => o.promoterId && team.has(o.promoterId)),
    'organizador',
    (o) => o.promoterId!,
  );
}
