/**
 * Transacciones (panel): cada compra de entradas y cada venta de barra, con dos estados distintos:
 *  - verificación: el sistema la registró (compra pagada, venta cargada);
 *  - conciliación: además aparece el pago en Mercado Pago con el mismo monto.
 */
export type TxScope = 'entradas' | 'barra';
export type TxState = 'verificada' | 'pendiente' | 'vencida' | 'devuelta' | 'anulada';
export type ReconState = 'sin_conciliar' | 'conciliada' | 'error' | 'manual' | 'no_aplica';
export interface OutsideSale { id: string; ticketTypeId: string; amount: number; method: 'otro' | 'efectivo' | 'transferencia'; at: string }

export interface TxRow {
  id: string; at: string; who: string; detail: string; method: string; amount: number; state: TxState; recon: ReconState; note: string | null;
  paymentId: string | null;
  mp: { amount: number; fee: number; net: number | null; method: string | null; payer: string | null; at: string | null } | null;
  extra: Record<string, any>;
}
export interface TxTotals {
  total: number; count: number; reconciled: number; reconciledCount: number; unreconciled: number; unreconciledCount: number;
  error: number; errorCount: number; manual: number; manualCount: number; notApplicable: number; notApplicableCount: number; rows: number; fees: number;
}
export interface MpPayment { id: string; at: string; amount: number; fee: number | null; net: number | null; payer: string | null; method: string | null; type: string | null; detail: string | null }
export interface ReconStatus {
  last: { at: string; ok: boolean; source: 'auto' | 'manual'; fetched: number; matched: number; errors: number; message: string | null } | null;
  lastOk: string | null;
}

export const METHOD_LABEL: Record<string, string> = {
  mp: 'Mercado Pago', transferencia: 'Transferencia', gratis: 'Gratis', beneficio: 'Beneficio', efectivo: 'Efectivo', saldo: 'Saldo de consumición',
};
export const STATE_LABEL: Record<TxState, string> = { verificada: 'Verificada', pendiente: 'Pendiente de pago', vencida: 'Vencida', devuelta: 'Devuelta', anulada: 'Anulada' };
export const RECON_LABEL: Record<ReconState, string> = {
  sin_conciliar: 'Sin conciliar', conciliada: 'Conciliada', error: 'Error en conciliación', manual: 'Verificada a mano', no_aplica: 'No aplica',
};

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

export function parseRows(list: any[] | null | undefined): TxRow[] {
  return (list ?? []).map((r) => ({
    id: r.id, at: r.at, who: r.who ?? '—', detail: r.detail ?? '', method: r.method ?? '', amount: n(r.amount), state: r.state, recon: r.recon, note: r.note ?? null, paymentId: r.payment_id ?? null,
    mp: r.payment_id && r.mp_amount != null ? { amount: n(r.mp_amount), fee: n(r.mp_fee), net: r.mp_net == null ? null : n(r.mp_net), method: r.mp_method ?? null, payer: r.mp_payer ?? null, at: r.mp_at ?? null } : null,
    extra: r.extra ?? {},
  }));
}
export function parseTotals(t: Record<string, any> | null | undefined): TxTotals {
  return {
    total: n(t?.total), count: n(t?.cantidad), reconciled: n(t?.conciliado), reconciledCount: n(t?.cantidad_conciliada),
    unreconciled: n(t?.sin_conciliar), unreconciledCount: n(t?.cantidad_sin_conciliar), error: n(t?.error), errorCount: n(t?.cantidad_error),
    manual: n(t?.manual), manualCount: n(t?.cantidad_manual), notApplicable: n(t?.no_aplica), notApplicableCount: n(t?.cantidad_no_aplica), rows: n(t?.filas), fees: n(t?.comision),
  };
}
export const parseUnmatched = (list: any[] | null | undefined): MpPayment[] => (list ?? []).map((p) => ({
  id: p.id, at: p.hora, amount: n(p.monto), fee: p.comision == null ? null : n(p.comision), net: p.neto == null ? null : n(p.neto), payer: p.pagador ?? null, method: p.medio ?? null, type: p.tipo ?? null, detail: p.detalle ?? null,
}));
export const parseStatus = (r: Record<string, any> | null | undefined): ReconStatus => ({
  last: r?.ultima ? { at: r.ultima.hora, ok: !!r.ultima.ok, source: r.ultima.fuente, fetched: n(r.ultima.traidos), matched: n(r.ultima.conciliadas), errors: n(r.ultima.errores), message: r.ultima.mensaje ?? null } : null,
  lastOk: r?.ultima_ok ?? null,
});

/** ¿La conciliación automática está al día? Debería correr cada 10 minutos: pasada media hora sin una corrida buena, se avisa. */
export function reconHealth(s: ReconStatus, now = Date.now()): { tone: 'ok' | 'warn' | 'bad'; text: string } {
  if (!s.last) return { tone: 'warn', text: 'Todavía no se concilió nunca.' };
  const mins = (iso: string) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  const ago = (iso: string) => { const m = mins(iso); return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
  if (!s.last.ok) return { tone: 'bad', text: `La última conciliación (${ago(s.last.at)}) falló: ${s.last.message ?? 'no se pudo completar'}.` };
  if (s.lastOk && mins(s.lastOk) > 30) return { tone: 'warn', text: `Hace más de 30 minutos que no se concilia (última ${ago(s.lastOk)}).` };
  return { tone: 'ok', text: `Última conciliación ${ago(s.last.at)}: ${s.last.matched} ${s.last.matched === 1 ? 'conciliada' : 'conciliadas'}${s.last.errors ? `, ${s.last.errors} con error` : ''}.` };
}

// ─── Entradas y barra juntas ─────────────────────────────────────────────────
/** Una transacción con la sección de la que viene (para las vistas "Todo" y "Transferencias"). */
export interface ScopedRow { scope: TxScope; row: TxRow }

/** Suma por medio de pago (mismo nombre = mismo medio), de mayor a menor. */
export function mergeMethods(...lists: { name: string; amount: number; count: number }[][]) {
  const by = new Map<string, { name: string; amount: number; count: number }>();
  for (const list of lists) for (const m of list) {
    const cur = by.get(m.name) ?? { name: m.name, amount: 0, count: 0 };
    by.set(m.name, { name: m.name, amount: cur.amount + m.amount, count: cur.count + m.count });
  }
  return [...by.values()].sort((a, b) => b.amount - a.amount);
}

/** Cuánto entró por transferencia en esa transacción: en la barra, solo la parte pagada con transferencia (el resto pudo ser saldo). */
export const transferAmount = ({ scope, row }: ScopedRow) => (scope === 'barra' ? Number(row.extra?.transferencia) || 0 : row.amount);

/** Totales de transferencias: lo cobrado (verificadas) de entradas y de barra, y lo que todavía falta confirmar. */
export function transferTotals(rows: ScopedRow[]) {
  const out = { entradas: { amount: 0, count: 0 }, barra: { amount: 0, count: 0 }, pending: { amount: 0, count: 0 } };
  for (const r of rows) {
    const amount = transferAmount(r);
    if (r.row.state === 'verificada' && amount > 0) { out[r.scope].amount += amount; out[r.scope].count += 1; }
    else if (r.row.state === 'pendiente') { out.pending.amount += r.row.amount; out.pending.count += 1; }
  }
  return { ...out, total: out.entradas.amount + out.barra.amount, count: out.entradas.count + out.barra.count };
}

/** Las dos secciones en una sola lista, lo más nuevo primero. */
export const mergeRows = (entradas: TxRow[], barra: TxRow[]): ScopedRow[] =>
  [...entradas.map((row) => ({ scope: 'entradas' as const, row })), ...barra.map((row) => ({ scope: 'barra' as const, row }))]
    .sort((a, b) => b.row.at.localeCompare(a.row.at));
