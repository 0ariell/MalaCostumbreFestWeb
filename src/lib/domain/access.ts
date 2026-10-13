import type { DB, GuestEntry, Ticket } from './types';
import { parseToken, verifyToken } from './qr';

/** Resultado de un escaneo en puerta (docs/sistema.md §6). */
export type ScanResult =
  | { ok: true; kind: 'ticket'; ticket: Ticket; note?: string }
  | { ok: false; reason: ScanReason; ticket?: Ticket; message: string };

export type ScanReason = 'formato' | 'no_existe' | 'firma' | 'captura' | 'usada' | 'anulada' | 'blacklist';

export const isBlacklisted = (db: DB, dni: string) => db.blacklist.some((b) => b.dni === dni);

export async function validateScan(db: DB, raw: string, now = Date.now()): Promise<ScanResult> {
  const p = parseToken(raw);
  if (!p) return { ok: false, reason: 'formato', message: 'No es un QR de Mala Costumbre.' };
  const ticket = db.tickets.find((t) => t.id === p.ticketId);
  if (!ticket) return { ok: false, reason: 'no_existe', message: 'La entrada no existe.' };
  const check = await verifyToken(p, ticket.qrSecret, now);
  if (check === 'firma_invalida')
    return { ok: false, reason: 'firma', ticket, message: 'QR adulterado o de una entrada transferida.' };
  if (check === 'vencido')
    return { ok: false, reason: 'captura', ticket, message: 'QR vencido: es una captura. Pedile que abra la entrada en la web.' };
  return admitTicket(db, ticket, check === 'valido_fijo' ? 'QR fijo del mail' : undefined);
}

export function admitTicket(db: DB, ticket: Ticket, note?: string): ScanResult {
  if (ticket.status === 'anulada') return { ok: false, reason: 'anulada', ticket, message: 'Entrada anulada o reembolsada.' };
  if (ticket.status === 'usada') {
    const at = ticket.usedAt ? new Date(ticket.usedAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
    return { ok: false, reason: 'usada', ticket, message: `Ya ingresó${at ? ` a las ${at}` : ''}.` };
  }
  if (isBlacklisted(db, ticket.holderDni))
    return { ok: false, reason: 'blacklist', ticket, message: `DNI ${ticket.holderDni} en blacklist.` };
  return { ok: true, kind: 'ticket', ticket, note };
}

/** ¿El invitado de lista free puede entrar a esta hora? Horas "HH:MM" de la noche (después de las 12 cuenta como antes de medianoche). */
export function guestValidAt(g: GuestEntry, hhmm: string): boolean {
  if (!g.validUntil) return true;
  const norm = (h: string) => {
    const [hh, mm] = h.split(':').map(Number);
    return (hh! < 12 ? hh! + 24 : hh!) * 60 + mm!;
  };
  return norm(hhmm) <= norm(g.validUntil);
}

export function insideCount(db: DB): number {
  const ins = db.checkins.filter((c) => c.direction === 'in').length;
  const outs = db.checkins.filter((c) => c.direction === 'out').length;
  return ins - outs;
}
