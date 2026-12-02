/**
 * Compra online desde el navegador (etapa 3): solo pide el link de pago y consulta
 * el estado de la propia orden. Crear la orden y confirmar el pago pasa en el
 * servidor (funciones crear-pago y mp-webhook).
 */
import { supabaseUrl, supabaseKey, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { remoteStore } from './store';
import { fail, ok, type Result } from '@/lib/domain/types';
import type { CheckoutStart, OrderStatusInfo, PurchaseInput, RefundPending } from '@/lib/data/api';

async function authed(): Promise<string | null> {
  return auth.accessToken();
}

// Se guarda una huella en la pestaña, nunca el DNI ni los datos del comprador.
const ATTEMPT_KEY = 'mc-checkout-attempt';
let attempt: { fingerprint: string; id: string } | undefined;
async function checkoutAttempt(payload: object) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
  const fingerprint = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
  let saved = attempt;
  try { saved ??= JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) || 'null'); } catch { /* almacenamiento no disponible */ }
  attempt = saved?.fingerprint === fingerprint ? saved : { fingerprint, id: crypto.randomUUID() };
  try { sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt)); } catch { /* se conserva en memoria */ }
  return attempt.id;
}

export const payments = {
  async startCheckout(input: PurchaseInput): Promise<Result<CheckoutStart>> {
    const token = await authed();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const payload = { eventId: activeEventId, items: input.items, buyer: input.buyer, promoterCode: input.promoterCode, coupon: input.couponCode, method: input.method, vibe: input.vibe, salesLinkToken: input.salesLinkToken, expectedTotal: input.expectedTotal };
      const id = await checkoutAttempt(payload);
      const res = await fetch(`${supabaseUrl}/functions/v1/crear-pago`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, attemptId: id }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await res.json().catch(() => ({}));
      if ((data.expired || (res.ok && (data.free || data.transfer))) && attempt?.id === id) {
        attempt = undefined;
        try { sessionStorage.removeItem(ATTEMPT_KEY); } catch { /* almacenamiento no disponible */ }
      }
      if (!res.ok || !(data.initPoint || data.free || data.transfer)) return fail(data.error || 'No pudimos iniciar el pago. Probá de nuevo.', typeof data.code === 'string' ? data.code : undefined);
      if (data.free || data.transfer) void remoteStore.refresh(true);
      const t = data.transfer;
      return ok({
        orderId: data.orderId, initPoint: data.initPoint, free: !!data.free,
        transfer: t ? { code: t.code, total: t.total, reservedUntil: t.reserved_until, alias: t.alias, holder: t.holder ?? undefined, bank: t.bank ?? undefined, cbu: t.cbu ?? undefined } : undefined,
      });
    } catch {
      return fail('No hay conexión o el sistema tardó demasiado. Probá de nuevo.');
    }
  },

  async orderStatus(orderId: string): Promise<Result<OrderStatusInfo>> {
    const token = await authed();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=status,total,buyer_email,pay_method,mp_payment_id,short_code,reserved_until,transfer_reported_at,contract_total,balance_paid,balance_due_at`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000),
      });
      const rows = await res.json().catch(() => []);
      const o = Array.isArray(rows) ? rows[0] : null;
      return o ? ok({ status: o.status, total: o.total, buyerEmail: o.buyer_email, payMethod: o.pay_method, mpPaid: !!o.mp_payment_id, shortCode: o.short_code, reservedUntil: o.reserved_until, transferReportedAt: o.transfer_reported_at, contractTotal: o.contract_total, balancePaid: o.balance_paid, balanceDueAt: o.balance_due_at }) : fail('No encontramos esa compra en tu cuenta.');
    } catch { return fail('No hay conexión.'); }
  },

  /** Claves de las entradas propias (para dibujar su QR). */
  async ticketSecrets(): Promise<Result<Record<string, string>>> {
    // Con sesión, la web pública ya las trae en el mismo pedido que el resto (my_bootstrap).
    const cached = remoteStore.secrets();
    if (cached) return ok(cached);
    const token = await authed();
    if (!token) return fail('Sin sesión.');
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/my_ticket_secrets`, {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
        signal: AbortSignal.timeout(10000),
      });
      const rows = await res.json().catch(() => []);
      return res.ok && Array.isArray(rows) ? ok(Object.fromEntries(rows.map((r: { ticket_id: string; secret: string }) => [r.ticket_id, r.secret]))) : fail('No se pudieron cargar los QR.');
    } catch { return fail('No hay conexión.'); }
  },

  /** Devolución total por Mercado Pago (solo dueños; lo verifica el servidor). */
  async refundOrder(orderId: string, paymentId?: string): Promise<Result> {
    const token = await authed();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/devolver-pago`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, paymentId }),
        signal: AbortSignal.timeout(40000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return fail(data.error || 'No se pudo devolver. Probá de nuevo.');
      remoteStore.sync();
      return ok(undefined);
    } catch {
      return fail('No hay conexión o Mercado Pago tardó demasiado. Revisá en unos minutos si quedó devuelto antes de reintentar.');
    }
  },

  /** Pagos que entraron sin entrada (pago tardío sin cupo o monto distinto): hay que devolverlos. */
  async refundsPending(): Promise<Result<RefundPending[]>> {
    const token = await authed();
    if (!token) return fail('Sin sesión.');
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/refunds_pending`, {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: activeEventId }), signal: AbortSignal.timeout(10000),
      });
      const rows = await res.json().catch(() => []);
      if (!res.ok || !Array.isArray(rows)) return fail('No se pudieron revisar los pagos.');
      return ok(rows.map((r: { order_id: string; payment_id: string; motivo: string; total: number; buyer_name: string; at: string }) => ({
        orderId: r.order_id, paymentId: r.payment_id, reason: ({ 'pago.sin_cupo': 'sin_cupo', 'pago.duplicado': 'duplicado', 'pago.sin_entrada': 'sin_entrada', 'pago.monto_distinto': 'monto_distinto' } as const)[r.motivo as 'pago.sin_cupo'] ?? 'sin_entrada' as const,
        amount: r.total, buyerName: r.buyer_name, at: r.at,
      })));
    } catch { return fail('No hay conexión.'); }
  },

  /** Conciliación con Mercado Pago (solo dueños; solo lee). */
  async reconcileMp(days = 60): Promise<Result<Reconciliation>> {
    const token = await authed();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/conciliar-mp`, {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: activeEventId, days }), signal: AbortSignal.timeout(90000),
      });
      const data = await res.json().catch(() => ({}));
      return res.ok ? ok(data as Reconciliation) : fail(data.error || 'No se pudo conciliar.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') return fail('La conciliación tardó más de 90 segundos. Revisá los logs de Developer y volvé a intentar.');
      return fail('No se pudo conectar con la conciliación. Revisá tu conexión y volvé a intentar.');
    }
  },
};

export interface Reconciliation {
  days: number;
  mp: { approved: number; total: number; fees: number };
  ours: { paid: number; total: number };
  issues: { kind: 'pago_sin_entrada' | 'entrada_sin_pago' | 'devuelto_en_mp' | 'monto_distinto'; orderId: string; paymentId?: string; buyer?: string; mp?: number; total?: number; detail: string }[];
}
