import { batchesOf, peopleSold } from './batches';
import type { DB, Order } from './types';

/** Consultas de lectura para los tableros del panel. Lo que gana cada pública lo calcula la base (promoter_board). */

const paid = (db: DB) => db.orders.filter((o) => o.status === 'pagada');
const peopleOf = (db: DB, o: Order) =>
  o.items.reduce((a, i) => a + i.quantity * (db.ticketTypes.find((t) => t.id === i.ticketTypeId)?.peoplePerUnit ?? 1), 0);
/** Entrada sin cobro: QR gratis o regalo de Beneficios. */
const isFree = (o: Order) => o.payMethod === 'gratis' || o.payMethod === 'beneficio' || o.total === 0;

interface EventSummary {
  people: number;
  capacity: number;
  gross: number;
  /** Lo que entró por Mercado Pago (sobre eso se cobra la comisión de MP). */
  mp: number;
  transfer: number;
  cash: number;
  mpFees: number;
  barCreditSold: number;
  barCreditUsed: number;
}

export function eventSummary(db: DB): EventSummary {
  const os = paid(db);
  const gross = os.reduce((a, o) => a + o.total + (o.balancePaid??0), 0);
  const transfer = os.reduce((a,o) => a + (o.payMethod==='transferencia' ? o.total : 0) + (o.balancePayMethod==='transferencia' ? o.balancePaid??0 : 0),0);
  const mp = os.filter((o) => !isFree(o) && o.payMethod !== 'transferencia').reduce((a, o) => a + o.total, 0);
  const cash = os.reduce((a, o) => a + (o.balancePayMethod === 'efectivo' ? o.balancePaid ?? 0 : 0), 0);
  return {
    people: peopleSold(db),
    capacity: db.event.capacity,
    gross, mp, transfer, cash,
    mpFees: Math.round((mp * db.settings.mpFeePct) / 100),
    barCreditSold: db.wallets.reduce((a, w) => a + w.initial, 0),
    barCreditUsed: db.wallets.reduce((a, w) => a + (w.initial - w.balance), 0),
  };
}

export interface DayPoint { date: string; paid: number; free: number }

const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** Personas por día (pagas y gratis), desde la primera venta hasta hoy. */
export function salesByDay(db: DB, until = new Date()): DayPoint[] {
  const os = paid(db);
  if (!os.length) return [];
  const key = (d: Date) => DAY_KEY.format(d);
  const first = new Date(Math.min(...os.map((o) => new Date(o.createdAt).getTime())));
  const map = new Map<string, DayPoint>();
  for (let d = new Date(first); key(d) <= key(until); d.setDate(d.getDate() + 1)) map.set(key(d), { date: key(d), paid: 0, free: 0 });
  for (const o of os) {
    const p = map.get(key(new Date(o.createdAt)));
    if (!p) continue;
    if (isFree(o)) p.free += peopleOf(db, o); else p.paid += peopleOf(db, o);
  }
  return [...map.values()];
}

interface PromoterRow {
  userId: string;
  name: string;
  slug: string;
  people: number;
  revenue: number;
  checkedIn: number;
  active: boolean;
}

export function promoterRows(db: DB): PromoterRow[] {
  return db.promoters
    .map((p) => {
      const role = db.roles.find((r) => r.userId === p.userId && (r.role === 'rrpp' || r.role === 'organizador'));
      const tks = db.tickets.filter((t) => t.promoterId === p.userId && t.status !== 'anulada');
      return {
        userId: p.userId,
        name: db.profiles.find((x) => x.id === p.userId)?.name ?? '—',
        slug: p.slug,
        people: tks.length,
        revenue: paid(db).filter((o) => o.promoterId === p.userId).reduce((a, o) => a + o.subtotal + (o.balancePaid ?? 0), 0),
        checkedIn: tks.filter((t) => t.status === 'usada').length,
        active: role?.active ?? false,
      };
    })
    .sort((a, b) => b.people - a.people || b.revenue - a.revenue);
}

/** Públicas a cargo de un organizador. */
export function teamOf(db: DB, organizerId: string): string[] {
  return db.roles.filter((r) => r.role === 'rrpp' && r.parentId === organizerId).map((r) => r.userId);
}

export function teamRows(db: DB, organizerId: string): PromoterRow[] {
  const team = new Set(teamOf(db, organizerId));
  return promoterRows(db).filter((r) => team.has(r.userId));
}

export function batchProgress(db: DB) {
  const legacyArchived = new Set(db.settings.archivedTypes ?? []);
  return db.ticketTypes.filter((t) => !t.archivedAt && !legacyArchived.has(t.id))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((t) => ({ type: t, batches: batchesOf(db, t.id) }));
}
