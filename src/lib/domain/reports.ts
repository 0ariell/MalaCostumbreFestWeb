import { peopleSold } from './batches';
import type { DB, Order } from './types';
import type { OutsideSale } from './transactions';

/** Consultas de lectura para los tableros del panel. Lo que gana cada pública lo calcula la base (promoter_board). */

/** Billeteras de entradas vigentes: las anuladas o devueltas quedan en 0 pero con su crédito inicial. */
const liveWallets = (db: DB) => { const dead = new Set(db.tickets.filter((t) => t.status === 'anulada' && t.walletId).map((t) => t.walletId)); return db.wallets.filter((w) => !dead.has(w.id)); };
const paid = (db: DB) => db.orders.filter((o) => o.status === 'pagada');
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
  other: number;
  outsideGross: number;
  mpFees: number;
  barCreditSold: number;
  barCreditUsed: number;
}

export function eventSummary(db: DB, outside: OutsideSale[] = []): EventSummary {
  const os = paid(db);
  const outsideGross = outside.reduce((sum, s) => sum + s.amount, 0);
  const byMethod = (method: OutsideSale['method']) => outside.filter(s => s.method === method).reduce((sum, s) => sum + s.amount, 0);
  const gross = os.reduce((a, o) => a + o.total + (o.balancePaid??0), 0) + outsideGross;
  const transfer = os.reduce((a,o) => a + (o.payMethod==='transferencia' ? o.total : 0) + (o.balancePayMethod==='transferencia' ? o.balancePaid??0 : 0),0) + byMethod('transferencia');
  const mp = os.filter((o) => !isFree(o) && (o.payMethod ?? 'mp') === 'mp').reduce((a, o) => a + o.total, 0);
  const cash = os.reduce((a, o) => a + (o.balancePayMethod === 'efectivo' ? o.balancePaid ?? 0 : 0), 0) + byMethod('efectivo');
  return {
    people: peopleSold(db),
    capacity: db.event.capacity,
    gross, mp, transfer, cash, outsideGross, other: byMethod('otro'),
    mpFees: Math.round((mp * db.settings.mpFeePct) / 100),
    barCreditSold: liveWallets(db).reduce((a, w) => a + w.initial, 0),
    barCreditUsed: liveWallets(db).reduce((a, w) => a + (w.initial - w.balance), 0),
  };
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
