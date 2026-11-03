/**
 * Conciliación con Mercado Pago: lógica pura (sin APIs de Deno) para poder probarla con vitest.
 * La usa la función conciliar-auto, que corre cada 10 minutos y cuando un dueño lo pide.
 */

/** Lo que guardamos de cada pago de Mercado Pago (los nombres coinciden con recon_ingest en la base). */
export interface MpPaymentRow {
  id: string; status: string; status_detail: string | null; amount: number; net: number | null; fee: number; refunded: number;
  operation_type: string | null; payment_type: string | null; payment_method: string | null; external_reference: string | null;
  description: string | null; payer_name: string | null; payer_email: string | null; date_created: string | null; date_approved: string | null;
  /** Transferencias que entran: el detalle completo que manda Mercado Pago (para reconocer quién pagó). */
  detail?: Record<string, unknown>;
}

/** Las transferencias que entran a la cuenta (desde un banco o desde otra cuenta de Mercado Pago). */
export const isIncomingTransfer = (p: any) => p?.operation_type === 'account_fund' || p?.operation_type === 'money_transfer';

const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Un pago tal como lo devuelve /v1/payments/search → la fila que se guarda. */
export function mapPayment(p: any): MpPaymentRow {
  const fee = (Array.isArray(p?.fee_details) ? p.fee_details : []).reduce((a: number, f: any) => a + num(f?.amount), 0);
  const name = [p?.payer?.first_name, p?.payer?.last_name].filter((x) => typeof x === 'string' && x.trim()).join(' ') || p?.card?.cardholder?.name || null;
  return {
    id: String(p.id), status: String(p.status ?? 'unknown'), status_detail: text(p.status_detail, 80),
    amount: num(p.transaction_amount), net: p?.transaction_details?.net_received_amount == null ? null : num(p.transaction_details.net_received_amount),
    fee, refunded: num(p.transaction_amount_refunded),
    operation_type: text(p.operation_type, 40), payment_type: text(p.payment_type_id, 40), payment_method: text(p.payment_method_id, 40),
    external_reference: text(p.external_reference, 80), description: text(p.description, 200),
    payer_name: text(name, 120), payer_email: text(p?.payer?.email, 160),
    date_created: text(p.date_created, 40), date_approved: text(p.date_approved, 40),
    ...(isIncomingTransfer(p) ? { detail: p } : {}),
  };
}

/** Cuánto hacia atrás se mira: la corrida automática mira 3 días; a mano se puede pedir más (hasta 90). */
export function windowDays(source: string, asked: unknown): number {
  if (source !== 'manual') return 3;
  const n = Math.floor(Number(asked));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), 90) : 3;
}

/** Texto para el dueño cuando algo falla; nunca el mensaje técnico. */
export function failureMessage(kind: 'sin_token' | 'mp' | 'base'): string {
  return kind === 'sin_token' ? 'Mercado Pago todavía no está conectado.' : kind === 'mp' ? 'Mercado Pago no respondió.' : 'No se pudieron guardar los pagos.';
}
