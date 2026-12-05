/** Operaciones del cliente sobre sus entradas, por funciones seguras de la base. */
import { supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type ID, type Result } from '@/lib/domain/types';
import { remoteStore } from './store';

async function rpc<T = unknown>(fn: string, body: Record<string, unknown>): Promise<Result<T>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      // Los mensajes de la base ya están escritos para la persona (también los de permiso, 42501: docs/errores.md).
      return fail(String(data?.message || '') || (res.status === 403 ? 'Tu usuario no tiene permiso para hacer esto.' : 'No se pudo completar. Probá de nuevo.'));
    }
    void remoteStore.sync();
    return ok(data as T);
  } catch {
    return fail('No hay conexión. No se guardó nada: probá de nuevo.');
  }
}

export const operations = {
  /** Pasa la entrada a otra persona; el QR anterior deja de valer. */
  async transferTicket(ticketId: ID, to: { name: string; email: string; dni: string }): Promise<Result> {
    const r = await rpc('transfer_ticket', { p_ticket: ticketId, p_to_email: to.email, p_to_name: to.name, p_to_dni: to.dni });
    if (r.ok) void remoteStore.refresh(true);
    return r.ok ? ok(undefined) : r;
  },
};
