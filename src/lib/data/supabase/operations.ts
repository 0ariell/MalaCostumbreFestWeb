/** Operaciones del cliente sobre sus entradas, por funciones seguras de la base. */
import { invalidate } from '@/lib/data/query';
import { rpc as call } from '@/lib/data/client';
import { ok, type ID, type Result } from '@/lib/domain/types';
import { remoteStore } from './store';

async function rpc<T = unknown>(fn: string, body: Record<string, unknown>): Promise<Result<T>> {
  // Los mensajes de la base ya están escritos para la persona (también los de permiso, 42501: docs/errores.md).
  const r = await call<T>(fn, body, { timeoutMs: 15000, forbiddenMessage: 'Tu usuario no tiene permiso para hacer esto.',
    offlineMessage: 'No hay conexión. No se guardó nada: probá de nuevo.' });
  if (r.ok) { void remoteStore.sync(); void invalidate('refs'); }
  return r;
}

export const operations = {
  /** Un ingreso marcado por error (solo dueños): la entrada vuelve a valer; queda en el historial. */
  async undoCheckin(ticketId: ID): Promise<Result> {
    const r = await rpc('undo_checkin', { p_ticket: ticketId });
    return r.ok ? ok(undefined) : r;
  },
  /** Pasa la entrada a otra persona; el QR anterior deja de valer. */
  async transferTicket(ticketId: ID, to: { name: string; email: string; dni: string }): Promise<Result> {
    const r = await rpc('transfer_ticket', { p_ticket: ticketId, p_to_email: to.email, p_to_name: to.name, p_to_dni: to.dni });
    if (r.ok) void remoteStore.sync();
    return r.ok ? ok(undefined) : r;
  },
};
