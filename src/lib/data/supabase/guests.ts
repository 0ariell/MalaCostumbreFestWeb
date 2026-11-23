/**
 * Rol invitado. El invitado no lee tablas: todo sale de guest_view y guest_buyers, que la base vuelve a verificar
 * (rol activo en esta fecha + interruptor prendido). Los dueños ven y cambian los interruptores por RPC.
 */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import { parseGuestBuyers, parseGuestList, parseGuestView, type GuestAccess, type GuestBuyersPage, type GuestScope, type GuestView } from '@/lib/domain/guest';

async function rpc(name: string, body: Record<string, unknown>): Promise<Result<any>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return fail(String(data?.message || 'No se pudo cargar. Probá de nuevo.'));
    return ok(data);
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}

export const BUYERS_PAGE = 25;

export const guests = {
  /** Lo que el invitado puede ver de la fecha abierta (solo los bloques prendidos). */
  async view(): Promise<Result<GuestView>> {
    const r = await rpc('guest_view', { p_event: activeEventId });
    return r.ok ? ok(parseGuestView(r.value)) : r;
  },
  async buyers(q: string, page: number): Promise<Result<GuestBuyersPage>> {
    const r = await rpc('guest_buyers', { p_event: activeEventId, p_q: q.trim(), p_limit: BUYERS_PAGE, p_offset: Math.max(0, page) * BUYERS_PAGE });
    return r.ok ? ok(parseGuestBuyers(r.value)) : r;
  },
  /** Dueños: invitados de esta fecha con sus interruptores. */
  async list(): Promise<Result<GuestAccess[]>> {
    const r = await rpc('owner_guest_list', { p_event: activeEventId });
    return r.ok ? ok(parseGuestList(r.value)) : r;
  },
  /** Dueños: guarda los interruptores de un invitado (queda auditado en la base). */
  async setScopes(userId: string, scopes: GuestScope[]): Promise<Result<GuestScope[]>> {
    const r = await rpc('owner_guest_set_scopes', { p_event: activeEventId, p_user: userId, p_scopes: scopes });
    return r.ok ? ok(scopes) : r;
  },
};
