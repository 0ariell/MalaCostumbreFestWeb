/**
 * Control de barra: lo que ve el dueño de cada caja y las alertas que salen de comparar las cajas entre sí.
 * Las alertas no acusan: señalan dónde mirar. Los números los calcula el servidor; acá solo se ordenan y se comparan.
 */
import { money } from './money';

/** Hasta cuánto de diferencia en un cierre se toma como vuelto mal dado y no se avisa. */
export const CASH_TOLERANCE = 500;
/** Cuando una caja abierta debería tener más que esto, conviene que el encargado retire plata. */
export const CASH_ALERT = 150_000;
/** Una caja abierta más horas que estas se considera olvidada. */
export const FORGOTTEN_HOURS = 10;
/** Un pedido para deshacer sin resolver más minutos que estos se marca. */
export const STALE_REQUEST_MIN = 10;

export interface ControlShift {
  id: string; userId: string; name: string; station: string; openedAt: string; closedAt: string | null; closed: boolean;
  float: number; byLead: boolean; closedBy: string | null; closeNote: string | null; reviewNote: string | null;
  sales: number; total: number; cash: number; digital: number; wallet: number;
  voids: number; voidsTotal: number; voidsWithRequest: number; withdrawn: number;
  expected: number; counted: number | null; difference: number | null;
}
export interface ControlRequest {
  id: string; status: 'pendiente' | 'aprobada' | 'rechazada'; reason: string; requestedAt: string; decidedAt: string | null; note: string | null;
  who: string; decidedBy: string | null; station: string | null; total: number; saleAt: string; items: { name: string; quantity: number }[];
}
export interface ControlVoid { shiftId: string | null; at: string; reason: string | null; total: number; withRequest: boolean }
export interface ControlWithdrawal { shiftId: string; amount: number; at: string; by: string; note: string | null }
/** Un producto que se cuenta: lo contado al abrir, lo que entró y se perdió, lo vendido y lo contado al cerrar. */
export interface StockRow {
  id: string; name: string; category: string; price: number; units: number;
  opening: number | null; openingAt: string | null; closing: number | null; closingAt: string | null;
  restocks: number; shrink: number; sold: number; should: number | null; missing: number | null;
}
export type StockKind = 'apertura' | 'reposicion' | 'merma' | 'cierre';
export const parseStock = (list: any[] | null | undefined): StockRow[] => (list ?? []).map((r) => ({
  id: r.id, name: r.nombre, category: r.categoria, price: r.precio, units: r.unidades ?? 1,
  opening: r.apertura ?? null, openingAt: r.apertura_a ?? null, closing: r.cierre ?? null, closingAt: r.cierre_a ?? null,
  restocks: r.reposiciones ?? 0, shrink: r.mermas ?? 0, sold: r.vendidas ?? 0, should: r.deberia ?? null, missing: r.faltan ?? null,
}));

/** Cuántas quedan ahora de un producto que se cuenta (lo contado al abrir + lo que entró − rotas − vendidas). */
export interface StockLeft { id: string; left: number; base: number }
export type StockLevel = 'agotado' | 'bajo' | 'ok';
export const parseStockLeft = (list: any[] | null | undefined): Record<string, StockLeft> =>
  Object.fromEntries((list ?? []).filter((r) => r && typeof r.id === 'string' && Number.isFinite(Number(r.quedan)))
    .map((r) => [r.id, { id: r.id, left: Number(r.quedan), base: Number(r.base) || 0 }]));
/** "Se está acabando": quedan 2 o menos, o menos del 15 % de lo que hubo en la noche. */
export const lowThreshold = (base: number) => Math.max(2, Math.ceil(base * 0.15));
export function stockLevel(s: { left: number; base: number } | null | undefined): StockLevel | null {
  if (!s) return null;
  if (s.left <= 0) return 'agotado';
  return s.left <= lowThreshold(s.base) ? 'bajo' : 'ok';
}
/** Para el texto chico debajo del producto. */
export function stockText(s: { left: number; base: number } | null | undefined): string | null {
  const level = stockLevel(s);
  if (!level || !s) return null;
  return level === 'agotado' ? 'Agotada' : `Quedan ${s.left}`;
}

/** Con qué número arranca cada renglón: apertura y cierre, lo ya contado; entradas y rotas, vacío (se suma). */
export const startValue = (r: StockRow, kind: StockKind): number | null => kind === 'apertura' ? r.opening : kind === 'cierre' ? r.closing : null;

/**
 * El texto chico de cada renglón. El cierre es "a ciegas": nunca dice cuántas deberían quedar,
 * así el que cuenta anota lo que ve y la diferencia aparece después, en el control.
 */
export function stockHint(r: StockRow, kind: StockKind): string {
  const units = r.units > 1 ? ` · cada venta gasta ${r.units}` : '';
  if (kind === 'apertura') return r.opening === null ? `Sin contar todavía${units}` : `Contaste ${r.opening} al abrir${units}`;
  if (kind === 'cierre') return r.closing === null ? `Contá las que quedan${units}` : `Contaste ${r.closing} al cerrar`;
  const now = r.should !== null ? ` · quedan ${Math.max(0, r.should)}` : '';
  if (kind === 'reposicion') return `${r.restocks ? `Ya entraron ${r.restocks}` : 'Todavía no entró ninguna'}${now}`;
  return `${r.shrink ? `Ya cargaste ${r.shrink}` : 'Ninguna cargada'}${now}`;
}

/** Después de cerrar: los productos donde lo contado no coincide con lo que debería haber. */
export const stockDifferences = (rows: StockRow[]) =>
  rows.filter((r) => r.closing !== null && r.missing !== null && r.missing !== 0)
    .map((r) => ({ id: r.id, name: r.name, missing: r.missing!, value: r.missing! * r.price }))
    .sort((a, b) => b.value - a.value);

export interface Control { shifts: ControlShift[]; requests: ControlRequest[]; voids: ControlVoid[]; withdrawals: ControlWithdrawal[]; stock: StockRow[] }

export interface Flag { id: string; level: 'alta' | 'media'; shiftId: string | null; who: string; title: string; detail: string }

const items = (list: any[] | null | undefined) => (list ?? []).map((i) => ({ name: String(i.nombre ?? 'Producto'), quantity: Number(i.cantidad) || 0 }));

export function parseControl(raw: Record<string, any>): Control {
  return {
    shifts: (raw.cajas ?? []).map((c: any): ControlShift => ({
      id: c.id, userId: c.user_id, name: c.nombre, station: c.barra, openedAt: c.abierta_a, closedAt: c.cerrada_a ?? null, closed: !!c.cerrada,
      float: c.fondo, byLead: !!c.por_encargado, closedBy: c.cerrada_por ?? null, closeNote: c.nota_cierre ?? null, reviewNote: c.nota_revision ?? null,
      sales: c.ventas, total: c.total, cash: c.efectivo, digital: c.transferencia, wallet: c.saldo,
      voids: c.anuladas, voidsTotal: c.anuladas_total, voidsWithRequest: c.anuladas_con_pedido, withdrawn: c.retiros,
      expected: c.esperado, counted: c.contado ?? null, difference: c.diferencia ?? null,
    })),
    requests: (raw.pedidos ?? []).map((r: any): ControlRequest => ({
      id: r.id, status: r.estado, reason: r.motivo, requestedAt: r.pedido_a, decidedAt: r.resuelto_a ?? null, note: r.nota ?? null,
      who: r.quien, decidedBy: r.resolvio ?? null, station: r.barra ?? null, total: r.total, saleAt: r.venta_a, items: items(r.productos),
    })),
    voids: (raw.anulaciones ?? []).map((a: any): ControlVoid => ({ shiftId: a.shift_id ?? null, at: a.hora, reason: a.motivo ?? null, total: a.total, withRequest: !!a.con_pedido })),
    withdrawals: (raw.retiros ?? []).map((w: any): ControlWithdrawal => ({ shiftId: w.shift_id, amount: w.monto, at: w.hora, by: w.por ?? '—', note: w.nota ?? null })),
    stock: parseStock(raw.inventario),
  };
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const hoursBetween = (from: string, to: number) => Math.max(0, (to - new Date(from).getTime()) / 3_600_000);

/** Totales de la noche para la franja de arriba. */
export function nightTotals(c: Control) {
  const open = c.shifts.filter((s) => !s.closed);
  const closed = c.shifts.filter((s) => s.closed);
  return {
    open: open.length,
    cashInOpen: open.reduce((a, s) => a + s.expected, 0),
    /** Suma de lo que faltó y sobró en las cajas cerradas (negativo = faltó plata). */
    difference: closed.reduce((a, s) => a + (s.difference ?? 0), 0),
    missing: closed.reduce((a, s) => a + Math.min(s.difference ?? 0, 0), 0),
    closed: closed.length,
    pending: c.requests.filter((r) => r.status === 'pendiente').length,
    total: c.shifts.reduce((a, s) => a + s.total, 0),
    sales: c.shifts.reduce((a, s) => a + s.sales, 0),
  };
}

/** Avisos para mirar, de más a menos importante. */
export function barFlags(c: Control, now = Date.now()): Flag[] {
  const out: Flag[] = [];
  for (const s of c.shifts) {
    const who = s.name;
    if (s.closed && s.difference !== null && Math.abs(s.difference) > CASH_TOLERANCE) {
      const short = s.difference < 0;
      const amount = Math.abs(s.difference);
      out.push({
        id: `dif-${s.id}`, level: short ? (amount >= 3000 ? 'alta' : 'media') : 'media', shiftId: s.id, who,
        title: short ? `${who}: faltan ${money(amount)}` : `${who}: sobran ${money(amount)}`,
        detail: `Cerró la caja de ${s.station}: debía haber ${money(s.expected)} y contó ${money(s.counted ?? 0)}.${short ? '' : ' Puede ser vuelto de menos o una venta sin cargar.'}`,
      });
    }
    const made = s.sales + s.voids;
    if (s.voids >= 3 && made > 0) {
      const pct = Math.round((s.voids / made) * 100);
      if (pct >= 15) out.push({
        id: `anu-${s.id}`, level: pct >= 25 && s.voids >= 4 ? 'alta' : 'media', shiftId: s.id, who,
        title: `${who}: deshizo ${s.voids} de ${made} ventas`,
        detail: `Es el ${pct} % de lo que cobró (${money(s.voidsTotal)}). Mirá los motivos que escribió.`,
      });
    }
    if (s.voidsWithRequest >= 2) out.push({
      id: `tarde-${s.id}`, level: 'media', shiftId: s.id, who,
      title: `${who}: ${s.voidsWithRequest} anulaciones fuera de tiempo`,
      detail: 'Pidió deshacer ventas pasados los 5 minutos y el encargado las aprobó.',
    });
    if (!s.closed) {
      if (s.expected >= CASH_ALERT) out.push({
        id: `plata-${s.id}`, level: 'media', shiftId: s.id, who,
        title: `${s.station}: la caja junta mucha plata`,
        detail: `Debería tener ${money(s.expected)}. Conviene que el encargado retire.`,
      });
      const hours = hoursBetween(s.openedAt, now);
      if (hours >= FORGOTTEN_HOURS) out.push({
        id: `olvidada-${s.id}`, level: 'media', shiftId: s.id, who,
        title: `${who}: la caja sigue abierta`,
        detail: `Hace ${Math.floor(hours)} horas. Si ya terminó, que la cierre o cerrala vos.`,
      });
    }
  }
  // Ritmo de ventas: una caja que vende mucho menos que las demás en el mismo rato.
  const rated = c.shifts.map((s) => {
    const hours = Math.min(hoursBetween(s.openedAt, s.closedAt ? new Date(s.closedAt).getTime() : now), 12);
    return { s, hours, rate: hours > 0 ? s.sales / hours : 0 };
  }).filter((x) => x.hours >= 1.5);
  if (rated.length >= 3) {
    for (const x of rated) {
      const peers = rated.filter((y) => y !== x).map((y) => y.rate);
      const typical = median(peers);
      if (typical >= 6 && x.rate < typical * 0.5) out.push({
        id: `ritmo-${x.s.id}`, level: 'media', shiftId: x.s.id, who: x.s.name,
        title: `${x.s.name}: vende mucho menos que el resto`,
        detail: `Lleva ${x.rate.toFixed(0)} ventas por hora y las demás cajas, ${typical.toFixed(0)}. Puede ser mala ubicación o ventas sin cargar.`,
      });
    }
  }
  for (const p of c.stock) {
    if (p.missing === null || p.missing === 0) continue;
    const value = Math.abs(p.missing) * p.price;
    const n = Math.abs(p.missing);
    out.push(p.missing > 0
      ? {
        id: `stock-${p.id}`, level: value >= 30_000 || n >= 5 ? 'alta' : 'media', shiftId: null, who: p.name,
        title: `Faltan ${n} de ${p.name}`,
        detail: `Salieron ${p.sold + p.missing} y se vendieron ${p.sold}: son ${money(value)} sin cobrar. Puede ser un trago cargado como otro más barato, un regalo o una rotura.`,
      }
      : {
        id: `stock-${p.id}`, level: 'media', shiftId: null, who: p.name,
        title: `Sobran ${n} de ${p.name}`,
        detail: 'Hay más de las que debería: puede faltar cargar una reposición o haber una venta de más.',
      });
  }
  for (const r of c.requests) {
    const minutes = (now - new Date(r.requestedAt).getTime()) / 60_000;
    if (r.status === 'pendiente' && minutes >= STALE_REQUEST_MIN) out.push({
      id: `pedido-${r.id}`, level: 'media', shiftId: null, who: r.who,
      title: `Pedido de ${r.who} sin resolver`,
      detail: `Hace ${Math.floor(minutes)} minutos que espera. Resolvelo en la lista de pedidos.`,
    });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'alta' ? -1 : 1));
}
