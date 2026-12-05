import { UUID_RE } from './mp.ts';

export interface RecoverableOrder {
  id: string; event_id: string; status: string; channel: string; pay_method: string;
  total: number; mp_payment_id: string | null;
  order_items: { ticket_types: { sold_outside: boolean } | null }[];
}
export interface ApiPayment {
  id: string | number; status: string; external_reference?: string;
  transaction_amount: number; transaction_amount_refunded?: number; currency_id: string;
  operation_type?: string; date_approved?: string | null;
}
type Confirm = (input: { p_order: string; p_payment_id: string; p_status: string; p_amount: number; p_currency: string }) => Promise<unknown>;

/** Un pago aprobado hace menos de esto puede estar todavía en camino por el webhook: se confirma igual, pero no cuenta
 * como "recuperado" (la alarma de webhook perdido no salta porque la conciliación le ganó por segundos). */
export const RECOVER_GRACE_MS = 3 * 60_000;

/** Se ejecuta solo con respuestas autenticadas de la API de MP, nunca con el cuerpo de un webhook. */
export async function recoverPayments(eventId: string, payments: ApiPayment[], findOrders: (ids: string[]) => Promise<RecoverableOrder[]>, confirm: Confirm, now = Date.now()): Promise<number> {
  const approved = payments.filter(p => p.status === 'approved' && p.currency_id === 'ARS'
    && p.operation_type === 'regular_payment' && p.transaction_amount_refunded === 0
    && Number.isFinite(p.transaction_amount) && p.transaction_amount > 0
    && /^\d+$/.test(String(p.id)) && typeof p.external_reference === 'string' && UUID_RE.test(p.external_reference));
  const ids = [...new Set(approved.map(p => p.external_reference!.toLowerCase()))];
  let recovered = 0;
  for (let offset = 0; offset < ids.length; offset += 100) {
    const orders = await findOrders(ids.slice(offset, offset + 100));
    const byId = new Map(orders.filter(o => o.event_id === eventId && o.channel === 'online' && o.pay_method === 'mp'
      && ['pendiente', 'expirada'].includes(o.status) && o.mp_payment_id === null
      && o.order_items?.length > 0 && o.order_items.every(item => item.ticket_types?.sold_outside === false)).map(o => [o.id, o]));
    for (const p of approved) {
      const orderId = p.external_reference!.toLowerCase();
      const o = byId.get(orderId);
      if (!o || p.transaction_amount !== o.total) continue;
      const result = await confirm({ p_order: o.id, p_payment_id: String(p.id), p_status: p.status, p_amount: p.transaction_amount, p_currency: p.currency_id });
      // La RPC vuelve a comprobar estado, monto, moneda, identidad e inventario bajo bloqueo.
      const approvedAt = p.date_approved ? Date.parse(p.date_approved) : NaN;
      if (result === 'aprobado' && !(now - approvedAt < RECOVER_GRACE_MS)) recovered++;
      // Otros cobros para la misma orden pasan también por la RPC: los registra como duplicados, sin emitir de nuevo.
      if (!['aprobado', 'repetido', 'sin_cupo', 'pago_duplicado', 'estado_anulada', 'estado_reembolsada'].includes(String(result))) {
        throw new Error('No se pudo recuperar un pago de Mercado Pago.');
      }
    }
  }
  return recovered;
}
