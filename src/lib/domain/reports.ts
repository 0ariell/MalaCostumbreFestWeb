import { batchesOf, peopleSold } from './batches';
import { promoterCash } from './cash';
import { organizerCommission, promoterCommission, teamOf } from './commissions';
import { insideCount } from './access';
import type { DB, Order } from './types';

/** Consultas de lectura para los tableros. En producción son vistas SQL (ver 0001_init.sql §vistas). */

const paid = (db: DB) => db.orders.filter((o) => o.status === 'pagada');
const peopleOf = (db: DB, o: Order) =>
  o.items.reduce((a, i) => a + i.quantity * (db.ticketTypes.find((t) => t.id === i.ticketTypeId)?.peoplePerUnit ?? 1), 0);

export interface EventSummary {
  people: number;
  capacity: number;
  gross: number;
  online: number;
  cash: number;
  direct: number;
  mpFees: number;
  rrppCommissions: number;
  organizerCommissions: number;
  net: number;
  barCreditSold: number;
  barCreditUsed: number;
  barExtra: number;
  inside: number;
  guests: number;
  guestsIn: number;
}

export function eventSummary(db: DB): EventSummary {
  const os = paid(db);
  const gross = os.reduce((a, o) => a + o.total, 0);
  const online = os.filter((o) => o.channel === 'online').reduce((a, o) => a + o.total, 0);
  const direct = os.filter((o) => !o.promoterId).reduce((a, o) => a + o.total, 0);
  const rrpp = db.promoters.reduce((a, p) => a + promoterCommission(db, p.userId).commission, 0);
  const orgs = db.roles.filter((r) => r.role === 'organizador').reduce((a, r) => a + organizerCommission(db, r.userId).commission, 0);
  const mpFees = Math.round((online * db.settings.mpFeePct) / 100);
  return {
    people: peopleSold(db),
    capacity: db.event.capacity,
    gross, online, cash: gross - online, direct, mpFees,
    rrppCommissions: rrpp, organizerCommissions: orgs,
    net: gross - mpFees - rrpp - orgs,
    barCreditSold: db.wallets.reduce((a, w) => a + w.initial, 0),
    barCreditUsed: db.wallets.reduce((a, w) => a + (w.initial - w.balance), 0),
    barExtra: db.barSales.reduce((a, s) => a + s.paidExtra, 0),
    inside: insideCount(db),
    guests: db.guests.length,
    guestsIn: db.guests.filter((g) => g.checkedInAt).length,
  };
}

export interface DayPoint { date: string; online: number; cash: number }

const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** Personas vendidas por día (online vs efectivo), desde la primera venta hasta hoy. */
export function salesByDay(db: DB, until = new Date()): DayPoint[] {
  const os = paid(db);
  if (!os.length) return [];
  const key = (d: Date) => DAY_KEY.format(d);
  const first = new Date(Math.min(...os.map((o) => new Date(o.createdAt).getTime())));
  const map = new Map<string, DayPoint>();
  for (let d = new Date(first); key(d) <= key(until); d.setDate(d.getDate() + 1)) map.set(key(d), { date: key(d), online: 0, cash: 0 });
  for (const o of os) {
    const p = map.get(key(new Date(o.createdAt)));
    if (!p) continue;
    if (o.channel === 'online') p.online += peopleOf(db, o); else p.cash += peopleOf(db, o);
  }
  return [...map.values()];
}

export interface PromoterRow {
  userId: string;
  name: string;
  slug: string;
  organizerId?: string;
  organizerName?: string;
  people: number;
  revenue: number;
  online: number;
  cash: number;
  commission: number;
  owed: number;
  rendered: number;
  guests: number;
  guestQuota: number;
  guestsIn: number;
  checkedIn: number;
  active: boolean;
}

export function promoterRows(db: DB): PromoterRow[] {
  return db.promoters
    .map((p) => {
      const prof = db.profiles.find((x) => x.id === p.userId);
      const role = db.roles.find((r) => r.userId === p.userId && (r.role === 'rrpp' || r.role === 'organizador'));
      const os = paid(db).filter((o) => o.promoterId === p.userId);
      const com = promoterCommission(db, p.userId);
      const cash = promoterCash(db, p.userId);
      const guests = db.guests.filter((g) => g.promoterId === p.userId);
      const tks = db.tickets.filter((t) => t.promoterId === p.userId && t.status !== 'anulada');
      return {
        userId: p.userId,
        name: prof?.name ?? '—',
        slug: p.slug,
        organizerId: role?.parentId,
        organizerName: db.profiles.find((x) => x.id === role?.parentId)?.name,
        people: tks.length,
        revenue: os.reduce((a, o) => a + o.subtotal, 0),
        online: os.filter((o) => o.channel === 'online').reduce((a, o) => a + o.subtotal, 0),
        cash: os.filter((o) => o.channel === 'efectivo').reduce((a, o) => a + o.subtotal, 0),
        commission: com.commission,
        owed: cash.owed,
        rendered: cash.rendered,
        guests: guests.length,
        guestQuota: p.guestQuota,
        guestsIn: guests.filter((g) => g.checkedInAt).length,
        checkedIn: tks.filter((t) => t.status === 'usada').length,
        active: role?.active ?? false,
      };
    })
    .sort((a, b) => b.people - a.people || b.revenue - a.revenue);
}

export function teamRows(db: DB, organizerId: string): PromoterRow[] {
  const team = new Set(teamOf(db, organizerId));
  return promoterRows(db).filter((r) => team.has(r.userId));
}

export function batchProgress(db: DB) {
  return [...db.ticketTypes]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((t) => ({ type: t, batches: batchesOf(db, t.id) }));
}
