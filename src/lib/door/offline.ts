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
  /** Plan 14: grupo (id del titular), acceso VIP y hora límite de ingreso (ISO). */
  passId?: string;
  vip?: boolean;
  deadline?: string | null;
  /** Lo que todavía falta pagar de una mesa señada. No es saldo de barra. */
  balanceDue?: number;
}

/** Grupo a la espera de "¿cuántos entran?". */
export interface GroupInfo { passId: string; size: number; used: number; remaining: number }
export interface GroupAdmission { ticketId: string; at: string }

export type DoorReason = 'formato' | 'no_existe' | 'firma_invalida' | 'vencido' | 'usada' | 'anulada' | 'blacklist' | 'sin_permiso' | 'error' | 'almacenamiento' | 'horario' | 'otra_fiesta';
export type DoorVerdict =
  | { ok: true; ticketId: string; name: string; dni: string; typeName?: string; fijo: boolean; offline: boolean; manual?: boolean; vip?: boolean; balanceDue?: number;
      /** Grupo: pending = todavía no entró nadie en este escaneo (hay que elegir cuántos); admitted = cuántos entraron. */
      group?: GroupInfo & { pending: boolean; admitted?: number; admissions?: GroupAdmission[] } }
  | { ok: false; reason: DoorReason; ticketId?: string; name?: string; dni?: string; usedAt?: string | null; offline: boolean };

/** Elegir cuántos entran en un grupo todavía no es un ingreso. */
export function shouldRecordOffline(v: DoorVerdict): v is Extract<DoorVerdict, { ok: true }> {
  return v.ok && !v.group?.pending;
}

/** Los del grupo (incluido el titular), en el mismo orden en que la base los hace entrar. */
/** QR de la lista: uno por entrada suelta y uno por grupo o mesa. Escaneado = ya entró alguien con ese QR. */
export function qrCounts(entries: Iterable<DoorEntry>): { total: number; scanned: number } {
  const qr = new Map<string, boolean>();
  for (const e of entries) {
    if (e.status === 'anulada') continue;
    const id = e.passId ?? e.ticketId;
    qr.set(id, (qr.get(id) ?? false) || e.status === 'usada');
  }
  let scanned = 0;
  for (const v of qr.values()) if (v) scanned++;
  return { total: qr.size, scanned };
}

export function groupMembers(entries: Iterable<DoorEntry>, passId: string): DoorEntry[] {
  const out: DoorEntry[] = [];
  for (const e of entries) if ((e.passId ?? e.ticketId) === passId && e.status !== 'anulada') out.push(e);
  return out.sort((a, b) => Number(b.ticketId === passId) - Number(a.ticketId === passId) || a.ticketId.localeCompare(b.ticketId));
}
export function groupInfo(entries: Iterable<DoorEntry>, passId: string): GroupInfo {
  const m = groupMembers(entries, passId);
  const used = m.filter((e) => e.status === 'usada').length;
  return { passId, size: m.length, used, remaining: m.length - used };
}
/** Refleja exactamente las admisiones confirmadas por la base, aunque la lista local esté desactualizada. */
export function applyConfirmedGroupAdmissions(entries: DoorEntry[], passId: string, admissions: GroupAdmission[]): DoorEntry[] {
  const confirmed = new Map(admissions.map(({ ticketId, at }) => [ticketId, at]));
  return entries.map((entry) => {
    const at = confirmed.get(entry.ticketId);
    return at && (entry.passId ?? entry.ticketId) === passId
      ? { ...entry, status: 'usada' as const, usedAt: at }
      : entry;
  });
}
const pastDeadline = (e: DoorEntry, now: number) => !!e.deadline && now > new Date(e.deadline).getTime();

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
  // Titular de un grupo: se muestra cuántos quedan y se elige cuántos entran.
  if ((e.passId ?? e.ticketId) === e.ticketId) {
    const g = groupInfo(entries.values(), e.ticketId);
    if (g.size > 1) {
      if (e.blocked) return { ok: false, reason: 'blacklist', ...who, offline: true };
      if (pastDeadline(e, now)) return { ok: false, reason: 'horario', ...who, offline: true };
      if (g.remaining === 0) return { ok: false, reason: 'usada', usedAt: e.usedAt, ...who, offline: true };
      return { ok: true, ...who, typeName: e.typeName, vip: e.vip, balanceDue: e.balanceDue, fijo: check === 'valido_fijo', offline: true, group: { ...g, pending: true } };
    }
  }
  return admitOffline(e, check === 'valido_fijo', now);
}

/** Ingreso con la entrada ya identificada (QR verificado o búsqueda por DNI). */
export function admitOffline(e: DoorEntry, fijo = false, now = Date.now()): DoorVerdict {
  const who = { ticketId: e.ticketId, name: e.holderName, dni: e.holderDni };
  if (e.status === 'anulada') return { ok: false, reason: 'anulada', ...who, offline: true };
  if (e.status === 'usada') return { ok: false, reason: 'usada', usedAt: e.usedAt, ...who, offline: true };
  if (e.blocked) return { ok: false, reason: 'blacklist', ...who, offline: true };
  if (pastDeadline(e, now)) return { ok: false, reason: 'horario', ...who, offline: true };
  return { ok: true, ...who, typeName: e.typeName, vip: e.vip, balanceDue: e.balanceDue, fijo, offline: true };
}

export const REASON_TEXT: Record<DoorReason, string> = {
  formato: 'Eso no es un QR de Mala Costumbre.',
  no_existe: 'No figura en la lista de este celular. Si compró hace poco, actualizá la lista y probá de nuevo.',
  firma_invalida: 'QR no válido. Si la persona compró o transfirió hace poco, actualizá la lista y probá de nuevo.',
  vencido: 'QR vencido: es una captura. Pedile que abra "Mis entradas" en su celular.',
  usada: 'Esta entrada ya ingresó.',
  anulada: 'Entrada anulada (devuelta o transferida).',
  blacklist: 'Persona bloqueada: no puede ingresar.',
  sin_permiso: 'Tu usuario no tiene permiso de puerta.',
  error: 'No se pudo verificar. Probá de nuevo.',
  almacenamiento: 'El celular no pudo guardar este ingreso. Liberá espacio del navegador antes de continuar.',
  horario: 'Fuera de horario: esta entrada (QR gratis) ya no vale para entrar.',
  otra_fiesta: 'QR de otra fecha: vale solo para la fiesta en la que se compró. No puede entrar hoy con este QR.',
};
