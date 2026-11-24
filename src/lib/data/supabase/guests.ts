/**
 * Rol invitado. El invitado no lee tablas: todo sale de guest_view y guest_buyers, que la base vuelve a verificar
 * (rol activo en esta fecha + interruptor prendido). Los dueños ven y cambian los interruptores por RPC.
 */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { parseGuestBuyers, parseGuestList, parseGuestState, parseGuestView, type GuestAccess, type GuestBuyersPage, type GuestState, type GuestView } from '@/lib/domain/guest';

/**
 * Qué salió mal, para que la pantalla diga lo justo y ofrezca el paso siguiente:
 *  - 'acceso': la base dice que ya no puede ver esto (le sacaron el acceso o el interruptor). No se reintenta.
 *  - 'sesion': la sesión venció. Hay que volver a ingresar.
 *  - 'red': sin conexión o el servidor no respondió a tiempo. Se reintenta solo.
 *  - 'otro': cualquier otro error.
 */
export type GuestErrorKind = 'acceso' | 'sesion' | 'red' | 'otro';
export type GuestResult<T> = { ok: true; value: T } | { ok: false; error: string; kind: GuestErrorKind };
const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });
const failAs = (kind: GuestErrorKind, error: string): { ok: false; error: string; kind: GuestErrorKind } => ({ ok: false, error, kind });

/** Mensajes propios de la base (en castellano, con su código): se muestran tal cual. Lo demás se traduce. */
const OWN_CODES = new Set(['42501', '22023', 'P0001']);

async function rpc(name: string, body: Record<string, unknown>): Promise<GuestResult<any>> {
  const token = await auth.accessToken();
  if (!token) return failAs('sesion', 'Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return ok(data);
    const code = String(data?.code ?? '');
    const own = OWN_CODES.has(code) && typeof data?.message === 'string' && data.message ? data.message : '';
    if (res.status === 401 || code.startsWith('PGRST30')) return failAs('sesion', 'Tu sesión venció. Volvé a ingresar.');
    if (code === '42501' || res.status === 403) return failAs('acceso', own || 'No tenés acceso a esta fecha.');
    if (res.status >= 500 || res.status === 408 || res.status === 429) return failAs('red', 'El sistema no respondió. Probá de nuevo en un rato.');
    return failAs('otro', own || 'No se pudo cargar. Probá de nuevo en un rato.');
  } catch { return failAs('red', 'No hay conexión. Revisá tu internet.'); }
}

export const BUYERS_PAGE = 25;

export const guests = {
  /** Lo que el invitado puede ver de la fecha abierta (solo los bloques prendidos). */
  async view(): Promise<GuestResult<GuestView>> {
    const r = await rpc('guest_view', { p_event: activeEventId });
    return r.ok ? ok(parseGuestView(r.value)) : r;
  },
  async buyers(q: string, page: number): Promise<GuestResult<GuestBuyersPage>> {
    const r = await rpc('guest_buyers', { p_event: activeEventId, p_q: q.trim(), p_limit: BUYERS_PAGE, p_offset: Math.max(0, page) * BUYERS_PAGE });
    return r.ok ? ok(parseGuestBuyers(r.value)) : r;
  },
  /** Dueños: invitados de esta fecha con sus interruptores. */
  async list(): Promise<GuestResult<GuestAccess[]>> {
    const r = await rpc('owner_guest_list', { p_event: activeEventId });
    return r.ok ? ok(parseGuestList(r.value)) : r;
  },
  /**
   * Dueños: guarda el estado completo (bloques y detalles) de un invitado; queda auditado en la base.
   * Devuelve lo que quedó guardado según la base (ordenado y sin repetidos), que es lo que hay que mostrar.
   */
  async setAccess(userId: string, state: GuestState): Promise<GuestResult<GuestState>> {
    const r = await rpc('owner_guest_set_access', { p_event: activeEventId, p_user: userId, p_scopes: state.scopes, p_details: state.details });
    return r.ok ? ok(parseGuestState(r.value)) : r;
  },
};
