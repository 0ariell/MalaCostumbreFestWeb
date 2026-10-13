/**
 * Puerta sin señal (plan 13 · C.3): decide PASA / NO PASA con la lista bajada antes de abrir.
 * Mismas reglas que check_in_token en la base: firma con la clave K, ventana de 30 s ± 1,
 * una sola vez, bloqueados no pasan. Lógica pura (sin red) para poder probarla.
 */
import { parseToken, verifyToken, windowAt } from '@/lib/domain/qr';

export interface DoorEntry {
  ticketId: string;
  holderName: string;
  holderDni: string;
  typeName: string;
  status: 'valida' | 'usada' | 'anulada';
  blocked: boolean;
  verifyKey: string;
  usedAt: string | null;
}

export type DoorReason = 'formato' | 'no_existe' | 'firma_invalida' | 'vencido' | 'usada' | 'anulada' | 'blacklist' | 'sin_permiso' | 'error';
export type DoorVerdict =
  | { ok: true; ticketId: string; name: string; dni: string; typeName?: string; fijo: boolean; offline: boolean; manual?: boolean }
  | { ok: false; reason: DoorReason; ticketId?: string; name?: string; dni?: string; usedAt?: string | null; offline: boolean };

export async function checkOffline(raw: string, entries: Map<string, DoorEntry>, now = Date.now()): Promise<DoorVerdict> {
  const token = parseToken(raw);
  if (!token) return { ok: false, reason: 'formato', offline: true };
  const e = entries.get(token.ticketId);
  if (!e) return { ok: false, reason: 'no_existe', offline: true };
  let check = await verifyToken(token, e.verifyKey, now);
  // La base acepta la ventana actual ± 1 (relojes de celular adelantados): igual acá.
  if (check === 'vencido' && token.window === windowAt(now) + 1) check = 'valido';
  const who = { ticketId: e.ticketId, name: e.holderName, dni: e.holderDni };
  if (check === 'firma_invalida') return { ok: false, reason: 'firma_invalida', offline: true };
  if (check === 'vencido') return { ok: false, reason: 'vencido', ...who, offline: true };
  return admitOffline(e, check === 'valido_fijo');
}

/** Ingreso con la entrada ya identificada (QR verificado o búsqueda por DNI). */
export function admitOffline(e: DoorEntry, fijo = false): DoorVerdict {
  const who = { ticketId: e.ticketId, name: e.holderName, dni: e.holderDni };
  if (e.status === 'anulada') return { ok: false, reason: 'anulada', ...who, offline: true };
  if (e.status === 'usada') return { ok: false, reason: 'usada', usedAt: e.usedAt, ...who, offline: true };
  if (e.blocked) return { ok: false, reason: 'blacklist', ...who, offline: true };
  return { ok: true, ...who, typeName: e.typeName, fijo, offline: true };
}

export const REASON_TEXT: Record<DoorReason, string> = {
  formato: 'Eso no es un QR de Mala Costumbre.',
  no_existe: 'La entrada no existe.',
  firma_invalida: 'QR falso o adulterado.',
  vencido: 'QR vencido: es una captura. Pedile que abra "Mis entradas" en su celular.',
  usada: 'Esta entrada ya ingresó.',
  anulada: 'Entrada anulada (devuelta o transferida).',
  blacklist: 'Persona bloqueada: no puede ingresar.',
  sin_permiso: 'Tu usuario no tiene permiso de puerta.',
  error: 'No se pudo verificar. Probá de nuevo.',
};
