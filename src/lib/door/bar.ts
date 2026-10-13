/**
 * Barra real (plan 13 · C.4): leer el QR del cliente (bar_lookup) y cobrar (bar_charge).
 * Cada cobro lleva una referencia única: si se toca dos veces o se reintenta por mala señal,
 * la base devuelve el mismo cobro y no descuenta dos veces.
 */
import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { remoteStore } from '@/lib/data/supabase/store';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface BarClient { ticketId: string; name: string; type: string; seatRole: string | null; walletId: string | null; balance: number | null; initial: number | null }
export interface BarResult { saleId: string; total: number; fromWallet: number; extra: number; balance: number | null; repeated: boolean }

const REASONS: Record<string, string> = {
  formato: 'Eso no es un QR de Mala Costumbre.',
  no_existe: 'La entrada no existe.',
  firma_invalida: 'QR falso o adulterado.',
  vencido: 'QR vencido (captura). Pedile que abra "Mis entradas".',
  anulada: 'Entrada anulada: no tiene saldo.',
};

async function rpc(fn: string, body: unknown) {
  const token = await auth.accessToken();
  if (!token) throw new Error('Tu sesión venció. Volvé a ingresar.');
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(String(data?.message || 'No se pudo completar.').replace(/^Sin permiso$/, 'Tu usuario no tiene permiso de barra.'));
  return data;
}

export const bar = {
  async lookup(raw: string): Promise<Result<BarClient>> {
    try {
      const r = await rpc('bar_lookup', { p_token: raw });
      if (!r?.ok) return fail(REASONS[r?.reason] ?? 'No se pudo leer el QR.');
      return ok({ ticketId: r.ticket_id, name: r.name, type: r.type, seatRole: r.seat_role, walletId: r.wallet_id, balance: r.balance, initial: r.initial });
    } catch (e) {
      return fail(e instanceof TypeError || (e as Error).name === 'TimeoutError' ? 'Sin señal: no se puede ver el saldo. Cobrá todo aparte.' : (e as Error).message);
    }
  },
  /** ref: misma referencia para reintentar el mismo cobro (no cobra dos veces). */
  async charge(input: { walletId: string | null; items: { productId: string; quantity: number }[]; method: 'efectivo' | 'qr_mp'; station: string; ref: string }): Promise<Result<BarResult>> {
    try {
      const r = await rpc('bar_charge', {
        p_event: activeEventId, p_wallet: input.walletId, p_items: input.items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
        p_method: input.method, p_station: input.station, p_ref: input.ref,
      });
      void remoteStore.sync();
      return ok({ saleId: r.sale_id, total: r.total, fromWallet: r.from_wallet, extra: r.extra, balance: r.balance ?? null, repeated: !!r.repetido });
    } catch (e) {
      return fail(e instanceof TypeError || (e as Error).name === 'TimeoutError' ? 'Sin señal: no se cobró. Probá de nuevo (no se cobra dos veces).' : (e as Error).message);
    }
  },
};
