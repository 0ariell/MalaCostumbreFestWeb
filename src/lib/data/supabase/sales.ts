/**
 * Plan 14 · N1: venta abierta/cerrada, transferencias bancarias, grupos (repartir) y el contador
 * "¿cornudo o infiel?". Todo por funciones seguras de la base, que validan permisos.
 */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import { remoteStore } from './store';

async function rpc<T = unknown>(fn: string, body: Record<string, unknown>, opts: { anon?: boolean } = {}): Promise<Result<T>> {
  const token = opts.anon ? null : await auth.accessToken();
  if (!opts.anon && !token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: supabaseKey, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return fail(String(data?.message || 'No se pudo completar. Probá de nuevo.'));
    if (!opts.anon) void remoteStore.sync();
    return ok(data as T);
  } catch {
    return fail('No hay conexión. Probá de nuevo.');
  }
}

export const sales = {
  /** Abrir, cerrar o programar la apertura de la venta (solo dueños). */
  setSaleStatus(status: 'en_venta' | 'pausada' | 'programada', opensAt?: string) {
    return rpc('set_sale_status', { p_event: activeEventId, p_status: status, p_opens_at: opensAt ?? null });
  },
  /** El comprador avisa que ya transfirió: la reserva no vence sola hasta que la revisen. */
  reportTransfer(orderId: string) { return rpc('report_transfer', { p_order: orderId }); },
  /** Un dueño confirma que la plata llegó: se emiten las entradas. */
  async confirmTransfer(orderId: string): Promise<Result<string>> {
    const r = await rpc<string>('confirm_transfer', { p_order: orderId });
    if (!r.ok) return r;
    if (r.value === 'sin_cupo') return fail('Ya no quedaba lugar: la compra quedó anulada y hay que devolver la transferencia.');
    return r;
  },
  rejectTransfer(orderId: string) { return rpc('reject_transfer', { p_order: orderId }); },
  /** Repartir: pasar N lugares del grupo a otra persona, con su propio QR. */
  splitPass(passId: string, count: number, to: { name: string; email: string; dni: string }) {
    return rpc<string>('split_pass', { p_pass: passId, p_count: count, p_to_email: to.email, p_to_name: to.name, p_to_dni: to.dni });
  },
  /** Contador público: solo totales. */
  async vibeCounts(): Promise<Result<{ cornudo: number; infiel: number }>> {
    const r = await rpc<{ cornudo: number; infiel: number }>('vibe_counts', { p_event: activeEventId }, { anon: true });
    return r.ok ? ok({ cornudo: Number(r.value?.cornudo ?? 0), infiel: Number(r.value?.infiel ?? 0) }) : r;
  },
};
