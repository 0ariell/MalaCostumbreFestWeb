/**
 * Equipo y cuentas: quitar del equipo (una fecha), cancelar invitaciones y borrar cuentas.
 * Todo lo verifica la base (solo dueños; la propia persona para su cuenta) y queda auditado.
 */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { remoteStore } from './store';
import { parseDeletable, type Deletable } from '@/lib/domain/accounts';
import { fail, ok, type Result } from '@/lib/domain/types';

async function post(path: string, body: Record<string, unknown>, timeout = 20000): Promise<Result<any>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}${path}`, {
      method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
    });
    const data = await res.json().catch(() => null);
    // Las funciones de la base y la edge function ya responden en castellano.
    if (!res.ok) return fail(String(data?.error || data?.message || 'No se pudo completar. Probá de nuevo.'));
    return ok(data);
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}

export const accounts = {
  /** "Quitar del equipo": borra su rol en esta fecha (solo si no tiene historial en ella). */
  async removeFromTeam(userId: string): Promise<Result> {
    const r = await post('/rest/v1/rpc/owner_remove_team_member', { p_event: activeEventId, p_user: userId });
    if (!r.ok) return r;
    await remoteStore.sync();
    return ok(undefined);
  },
  /** "Cancelar invitación" (auditada). */
  async cancelInvitation(id: string): Promise<Result> {
    const r = await post('/rest/v1/rpc/owner_cancel_invitation', { p_invitation: id });
    if (!r.ok) return r;
    await remoteStore.sync();
    return ok(undefined);
  },
  async cancelInvitations(ids: string[]): Promise<Result> {
    for (const id of ids) {
      const r = await post('/rest/v1/rpc/owner_cancel_invitation', { p_invitation: id });
      if (!r.ok) { await remoteStore.sync(); return r; }
    }
    await remoteStore.sync();
    return ok(undefined);
  },
  /** ¿Se puede borrar esta cuenta? (y si no, por qué). La propia persona puede preguntar por la suya. */
  async deletable(userId: string): Promise<Result<Deletable>> {
    const r = await post('/rest/v1/rpc/owner_account_deletable', { p_user: userId });
    return r.ok ? ok(parseDeletable(r.value)) : r;
  },
  /** Un dueño borra la cuenta de otra persona: confirm = su mail o su nombre. */
  async deleteAccount(userId: string, confirm: string): Promise<Result> {
    const r = await post('/functions/v1/borrar-cuenta', { user_id: userId, confirm, event_id: activeEventId }, 30000);
    if (!r.ok) return r;
    await remoteStore.sync().catch(() => undefined);
    return ok(undefined);
  },
  /** La persona borra su propia cuenta: confirm = su mail. */
  deleteMyAccount: (email: string) =>
    post('/functions/v1/borrar-cuenta', { confirm: email, event_id: activeEventId }, 30000) as Promise<Result<unknown>>,
};
