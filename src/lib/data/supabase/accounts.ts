/**
 * Equipo y cuentas: quitar del equipo (una fecha), cancelar invitaciones y borrar cuentas.
 * Todo lo verifica la base (solo dueños; la propia persona para su cuenta) y queda auditado.
 */
import { invalidate } from '@/lib/data/query';
import { activeEventId } from '@/config/supabase';
import { request } from '@/lib/data/client';
import { remoteStore } from './store';
import { parseDeletable, type Deletable } from '@/lib/domain/accounts';
import { ok, type Result } from '@/lib/domain/types';

// Las funciones de la base y la Edge Function ya responden en castellano (`message` o `error`).
const post = (path: string, body: Record<string, unknown>, timeout = 20000): Promise<Result<any>> =>
  request<any>(path, { method: 'POST', body: JSON.stringify(body) }, { timeoutMs: timeout });

export const accounts = {
  /** "Quitar del equipo": borra su rol en esta fecha (solo si no tiene historial en ella). */
  async removeFromTeam(userId: string): Promise<Result> {
    const r = await post('/rest/v1/rpc/owner_remove_team_member', { p_event: activeEventId, p_user: userId });
    if (!r.ok) return r;
    await Promise.all([remoteStore.sync(), invalidate('refs')]);
    return ok(undefined);
  },
  /** "Cancelar invitación" (auditada). */
  async cancelInvitation(id: string): Promise<Result> {
    const r = await post('/rest/v1/rpc/owner_cancel_invitation', { p_invitation: id });
    if (!r.ok) return r;
    await Promise.all([remoteStore.sync(), invalidate('refs')]);
    return ok(undefined);
  },
  async cancelInvitations(ids: string[]): Promise<Result> {
    for (const id of ids) {
      const r = await post('/rest/v1/rpc/owner_cancel_invitation', { p_invitation: id });
      if (!r.ok) { await Promise.all([remoteStore.sync(), invalidate('refs')]); return r; }
    }
    await Promise.all([remoteStore.sync(), invalidate('refs')]);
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
    await Promise.all([remoteStore.sync().catch(() => undefined), invalidate('refs')]);
    return ok(undefined);
  },
  /** La persona borra su propia cuenta: confirm = su mail. */
  deleteMyAccount: (email: string) =>
    post('/functions/v1/borrar-cuenta', { confirm: email, event_id: activeEventId }, 30000) as Promise<Result<unknown>>,
};
