/** Costo de las bebidas cerradas (solo dueños): cargarlo en la carta y ver la ganancia en Control de barra. */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { parseBarMargin, type BarMargin } from '@/lib/domain/barMargin';
import { fail, ok, type Result } from '@/lib/domain/types';

async function request<T>(path: string, init: RequestInit = {}): Promise<Result<T>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}${path}`, { ...init, headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) return fail(String(data?.message || 'No se pudo completar. Probá de nuevo.'));
    return ok(data as T);
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}

export const barMargin = {
  /** Lo que nos sale cada producto (id → $ por unidad). */
  async costs(): Promise<Result<Record<string, number>>> {
    const r = await request<{ product_id: string; unit_cost: number | null }[]>(`/rest/v1/bar_product_costs?event_id=eq.${activeEventId}&select=product_id,unit_cost`);
    if (!r.ok) return r;
    return ok(Object.fromEntries(r.value.filter((c) => c.unit_cost != null).map((c) => [c.product_id, Number(c.unit_cost)])));
  },
  setCost: (productId: string, cost: number | null) => request<null>('/rest/v1/rpc/set_bar_product_cost', { method: 'POST', body: JSON.stringify({ p_product: productId, p_cost: cost }) }),
  async summary(): Promise<Result<BarMargin>> {
    const r = await request<Record<string, any>>('/rest/v1/rpc/bar_margin', { method: 'POST', body: JSON.stringify({ p_event: activeEventId }) });
    return r.ok ? ok(parseBarMargin(r.value)) : r;
  },
};
