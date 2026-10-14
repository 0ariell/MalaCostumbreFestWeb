/**
 * Operaciones del equipo con plata y listas (todas por funciones seguras de la base, que validan
 * permisos, cupos, aforo y topes): venta en efectivo, rendición, conciliación e invitados.
 */
import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type GuestKind, type ID, type Order, type Result } from '@/lib/domain/types';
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
      const msg = String(data?.message || '');
      return fail(/^Sin permiso$/.test(msg) ? 'Tu usuario no tiene permiso para hacer esto.' : msg || 'No se pudo completar. Probá de nuevo.');
    }
    void remoteStore.sync();
    return ok(data as T);
  } catch {
    return fail('No hay conexión. No se guardó nada: probá de nuevo.');
  }
}

export const operations = {
  async cashSale(input: { ticketTypeId: ID; quantity: number; name: string; dni: string; email: string }): Promise<Result<Order>> {
    const r = await rpc<string>('cash_sale', { p_event: activeEventId, p_ticket_type: input.ticketTypeId, p_quantity: input.quantity, p_buyer: { name: input.name, dni: input.dni, email: input.email } });
    return r.ok ? ok({ id: r.value } as unknown as Order) : r;
  },
  async receiveCash(promoterId: ID, amount: number): Promise<Result> {
    const r = await rpc('receive_cash', { p_event: activeEventId, p_promoter: promoterId, p_amount: amount });
    return r.ok ? ok(undefined) : r;
  },
  async reconcileCash(cashEntryId: ID): Promise<Result> {
    const r = await rpc('reconcile_cash', { p_entry: cashEntryId });
    return r.ok ? ok(undefined) : r;
  },
  async addGuest(input: { name: string; dni: string; kind: GuestKind }): Promise<Result> {
    const r = await rpc('add_guest', { p_event: activeEventId, p_name: input.name, p_dni: input.dni, p_kind: input.kind });
    return r.ok ? ok(undefined) : r;
  },
  /** Pasa la entrada a otra persona; el QR anterior deja de valer. */
  async transferTicket(ticketId: ID, to: { name: string; email: string; dni: string }): Promise<Result> {
    const r = await rpc('transfer_ticket', { p_ticket: ticketId, p_to_email: to.email, p_to_name: to.name, p_to_dni: to.dni });
    if (r.ok) void remoteStore.refresh(true);
    return r.ok ? ok(undefined) : r;
  },
  async removeGuest(guestId: ID): Promise<Result> {
    const r = await rpc('remove_guest', { p_guest: guestId });
    return r.ok ? ok(undefined) : r;
  },
};
