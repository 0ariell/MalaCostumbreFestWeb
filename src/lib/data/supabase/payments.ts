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

export const payments = {
  async startCheckout(input: PurchaseInput): Promise<Result<CheckoutStart>> {
    const token = await authed();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/crear-pago`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: activeEventId, items: input.items, buyer: input.buyer, promoterCode: input.promoterCode, coupon: input.couponCode, method: input.method, vibe: input.vibe }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !(data.initPoint || data.free || data.transfer)) return fail(data.error || 'No pudimos iniciar el pago. Probá de nuevo.');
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
      const res = await fetch(`${supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=status,total,buyer_email,pay_method,short_code,reserved_until,transfer_reported_at`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000),
      });
      const rows = await res.json().catch(() => []);
      const o = Array.isArray(rows) ? rows[0] : null;
      return o ? ok({ status: o.status, total: o.total, buyerEmail: o.buyer_email, payMethod: o.pay_method, shortCode: o.short_code, reservedUntil: o.reserved_until, transferReportedAt: o.transfer_reported_at }) : fail('No encontramos esa compra en tu cuenta.');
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
    // Venta en efectivo: se anula (la plata se resuelve en mano) y se descuenta de la caja de la pública.
    if (!paymentId && remoteStore.get().orders.find((o) => o.id === orderId)?.channel === 'efectivo') {
      try {
        const res = await fetch(`${supabaseUrl}/rest/v1/rpc/cash_void`, {
          method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_order: orderId }), signal: AbortSignal.timeout(15000),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return fail(/^Sin permiso$/.test(data.message) ? 'Solo un dueño puede anular ventas.' : data.message || 'No se pudo anular.');
        remoteStore.sync();
        return ok(undefined);
      } catch { return fail('No hay conexión. No se anuló: probá de nuevo.'); }
    }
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
        orderId: r.order_id, paymentId: r.payment_id, reason: r.motivo === 'pago.sin_cupo' ? 'sin_cupo' as const : 'monto_distinto' as const,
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
        body: JSON.stringify({ eventId: activeEventId, days }), signal: AbortSignal.timeout(60000),
      });
      const data = await res.json().catch(() => ({}));
      return res.ok ? ok(data as Reconciliation) : fail(data.error || 'No se pudo conciliar.');
    } catch { return fail('No hay conexión o Mercado Pago tardó demasiado.'); }
  },
};

export interface Reconciliation {
  days: number;
  mp: { approved: number; total: number; fees: number };
  ours: { paid: number; total: number };
  issues: { kind: 'pago_sin_entrada' | 'entrada_sin_pago' | 'devuelto_en_mp' | 'monto_distinto'; orderId: string; paymentId?: string; buyer?: string; mp?: number; total?: number; detail: string }[];
}
