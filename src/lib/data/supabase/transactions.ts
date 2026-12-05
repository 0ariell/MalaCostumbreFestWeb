/**
 * Transacciones y conciliación con Mercado Pago (solo dueños). Los números los arma la base:
 * acá solo se piden, se leen y se mandan las decisiones del dueño (conciliar a mano, dar por buena, descartar).
 */
import { request, rpc } from '@/lib/data/client';
import { activeEventId } from '@/config/supabase';
import { ok, type Result } from '@/lib/domain/types';
import { parseTxSummary, type Bucket, type TxSummary } from '@/lib/domain/insights';
import { parseRows, parseStatus, parseTotals, parseUnmatched, type MpPayment, type OutsideSale, type ReconState, type ReconStatus, type TxRow, type TxScope, type TxTotals } from '@/lib/domain/transactions';


export interface TxFilters { recon?: ReconState | null; method?: string | null; q?: string; from?: string | null; to?: string | null; limit?: number; offset?: number }

export const transactions = {
  async outsideSales(): Promise<Result<OutsideSale[]>> {
    const r = await rpc<any[]>('outside_sales_list', { p_event: activeEventId });
    return r.ok ? ok((r.value ?? []).map(s => ({ id: s.id, ticketTypeId: s.ticket_type_id, amount: Number(s.amount), method: s.pay_method, at: s.created_at }))) : r;
  },
  async recordOutsideSale(typeId: string, amount: number, method: OutsideSale['method']): Promise<Result> {
    const r = await rpc('record_outside_sale', { p_type: typeId, p_amount: amount, p_method: method });
    return r.ok ? ok(undefined) : r;
  },
  async overview(scope: TxScope, f: TxFilters = {}): Promise<Result<{ rows: TxRow[]; totals: TxTotals }>> {
    const r = await rpc<Record<string, any>>('transactions_overview', {
      p_event: activeEventId, p_scope: scope, p_recon: f.recon || null, p_method: f.method || null, p_q: f.q?.trim() || null,
      p_from: f.from || null, p_to: f.to || null, p_limit: f.limit ?? 200, p_offset: f.offset ?? 0,
    });
    return r.ok ? ok({ rows: parseRows(r.value.filas), totals: parseTotals(r.value.totales) }) : r;
  },
  /** Resumen del período: plata, serie por hora o día y desgloses (medios, tipos, públicas, productos, barras, barmans). */
  async summary(scope: TxScope, from: string | null, to: string | null, bucket: Bucket): Promise<Result<TxSummary & { recon: TxTotals }>> {
    const r = await rpc<Record<string, any>>('transactions_summary', { p_event: activeEventId, p_scope: scope, p_from: from, p_to: to, p_bucket: bucket });
    return r.ok ? ok({ ...parseTxSummary(r.value), recon: parseTotals(r.value?.conciliacion) }) : r;
  },
  async status(): Promise<Result<ReconStatus>> {
    const r = await rpc<Record<string, any>>('recon_status', { p_event: activeEventId });
    return r.ok ? ok(parseStatus(r.value)) : r;
  },
  async unmatched(): Promise<Result<MpPayment[]>> {
    const r = await rpc<any[]>('recon_unmatched_payments', { p_event: activeEventId });
    return r.ok ? ok(parseUnmatched(r.value)) : r;
  },
  /** "Conciliar ahora": le pide a la función que traiga los pagos de Mercado Pago y haga el cruce. */
  async reconcileNow(days = 3): Promise<Result<{ fetched: number; matched: number; errors: number }>> {
    const r = await request<{ fetched?: number; matched?: number; errors?: number } | null>('/functions/v1/conciliar-auto', {
      method: 'POST', body: JSON.stringify({ eventId: activeEventId, days, source: 'manual' }),
    }, {
      timeoutMs: 90000, failMessage: 'No se pudo conciliar.',
      timeoutMessage: 'La conciliación tardó más de 90 segundos. Probá de nuevo en un rato.',
      offlineMessage: 'No se pudo conectar con la conciliación. Revisá tu conexión y volvé a intentar.',
    });
    return r.ok ? ok({ fetched: r.value?.fetched ?? 0, matched: r.value?.matched ?? 0, errors: r.value?.errors ?? 0 }) : r;
  },
  async link(kind: 'orden' | 'barra', ref: string, paymentId: string, note?: string): Promise<Result> {
    const r = await rpc<null>('recon_link', { p_event: activeEventId, p_kind: kind, p_ref: ref, p_payment: paymentId, p_note: note?.trim() || null });
    return r.ok ? ok(undefined) : r;
  },
  async accept(kind: 'orden' | 'barra', ref: string, note: string): Promise<Result> {
    const r = await rpc<null>('recon_accept', { p_event: activeEventId, p_kind: kind, p_ref: ref, p_note: note });
    return r.ok ? ok(undefined) : r;
  },
  async ignorePayment(paymentId: string, note: string): Promise<Result> {
    const r = await rpc<null>('recon_ignore_payment', { p_event: activeEventId, p_payment: paymentId, p_note: note });
    return r.ok ? ok(undefined) : r;
  },
};
