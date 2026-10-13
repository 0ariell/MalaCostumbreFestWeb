/**
 * Compra online desde el navegador (etapa 3): solo pide el link de pago y consulta
 * el estado de la propia orden. Crear la orden y confirmar el pago pasa en el
 * servidor (funciones crear-pago y mp-webhook).
 */
import { supabaseUrl, supabaseKey, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import type { PurchaseInput } from '@/lib/data/api';

async function authed(): Promise<string | null> {
  return auth.accessToken();
}

export const payments = {
  async startCheckout(input: PurchaseInput): Promise<Result<{ orderId: string; initPoint: string }>> {
    const token = await authed();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/crear-pago`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: activeEventId, items: input.items, buyer: input.buyer, promoterCode: input.promoterCode, coupon: input.couponCode }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.initPoint) return fail(data.error || 'No pudimos iniciar el pago. Probá de nuevo.');
      return ok({ orderId: data.orderId, initPoint: data.initPoint });
    } catch {
      return fail('No hay conexión o el sistema tardó demasiado. Probá de nuevo.');
    }
  },

  async orderStatus(orderId: string): Promise<Result<{ status: string; total: number; buyerEmail: string }>> {
    const token = await authed();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=status,total,buyer_email`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000),
      });
      const rows = await res.json().catch(() => []);
      const o = Array.isArray(rows) ? rows[0] : null;
      return o ? ok({ status: o.status, total: o.total, buyerEmail: o.buyer_email }) : fail('No encontramos esa compra en tu cuenta.');
    } catch { return fail('No hay conexión.'); }
  },

  /** Claves de las entradas propias (para dibujar su QR). */
  async ticketSecrets(): Promise<Result<Record<string, string>>> {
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
};
