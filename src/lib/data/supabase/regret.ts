/**
 * Botón de arrepentimiento (plan 13 · A.1.7): pedido sin cuenta con código de trámite,
 * y la lista para los dueños en el panel. Todo por funciones seguras de la base.
 */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface RegretRequest {
  id: string; code: string; name: string; dni: string; email: string; orderRef: string | null;
  orderId: string | null; inTerm: boolean; status: 'pendiente' | 'resuelto' | 'rechazado'; note: string | null; createdAt: string;
}

async function call<T>(path: string, init: RequestInit, token?: string | null): Promise<Result<T>> {
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: supabaseKey, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return fail(String(data?.message || 'No se pudo completar. Probá de nuevo.'));
    return ok(data as T);
  } catch {
    return fail('No hay conexión. Probá de nuevo en un rato.');
  }
}

export const regret = {
  /** Sin sesión: deja el pedido y devuelve el código de trámite con fecha y hora (la constancia). */
  request(input: { name: string; dni: string; email: string; order?: string }) {
    return call<{ code: string; at: string }>('rpc/regret_request', {
      method: 'POST',
      body: JSON.stringify({ p_event: activeEventId, p_name: input.name, p_dni: input.dni, p_email: input.email, p_order: input.order || null }),
    });
  },
  async list(): Promise<Result<RegretRequest[]>> {
    const token = await auth.accessToken();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    const r = await call<Record<string, unknown>[]>(`regret_requests?event_id=eq.${activeEventId}&order=created_at.desc&limit=200`, { method: 'GET' }, token);
    if (!r.ok) return r;
    return ok(r.value.map((x) => ({
      id: x.id as string, code: x.code as string, name: x.name as string, dni: x.dni as string, email: x.email as string,
      orderRef: x.order_ref as string | null, orderId: x.order_id as string | null, inTerm: x.in_term as boolean,
      status: x.status as RegretRequest['status'], note: x.note as string | null, createdAt: x.created_at as string,
    })));
  },
  async resolve(id: string, status: RegretRequest['status'], note?: string): Promise<Result> {
    const token = await auth.accessToken();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    const r = await call('rpc/regret_resolve', { method: 'POST', body: JSON.stringify({ p_id: id, p_status: status, p_note: note || null }) }, token);
    return r.ok ? ok(undefined) : r;
  },
};
