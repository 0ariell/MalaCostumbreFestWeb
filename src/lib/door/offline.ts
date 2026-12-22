/**
 * Puerta sin señal (plan 13 · C.3): decide PASA / NO PASA con la lista bajada antes de abrir.
 * Mismas reglas que check_in_token en la base: firma con la clave K, ventana de 30 s ± 1,
 * una sola vez, bloqueados no pasan. Lógica pura (sin red) para poder probarla.
 */
import { parseSigned, parseToken, verifySigned, verifyToken, windowAt } from '@/lib/domain/qr';

export interface DoorEntry {
  ticketId: string;
  holderName: string;
  holderDni: string;
  typeName: string;
  status: 'valida' | 'usada' | 'anulada';
  blocked: boolean;
  /** Clave para comprobar el QR de siempre (MC1). null si la fecha acepta solo QR firmados. */
  verifyKey: string | null;
  /** Generación vigente del QR firmado (MC2): cambia al transferir o repartir. */
  qrGen?: string;
  /** 16 hex del sha256 de la firma vigente: para celulares que no saben comprobar Ed25519 (no sirve para fabricar QR). */
  qrCheck?: string | null;
  usedAt: string | null;
  /** Plan 14: grupo (id del titular), acceso VIP y hora límite de ingreso (ISO). */
  passId?: string;
  vip?: boolean;
  deadline?: string | null;
  /** Lo que todavía falta pagar de una mesa señada. No es saldo de barra. */
  balanceDue?: number;
  /** Pasaje del bus (decisión 022): no vale en la puerta; se controla con la puerta "Bus". */
  bus?: boolean;
}

/** Nombre de puerta reservado: con él, este celular controla la subida al bus en vez del ingreso. Igual que en la base. */
export const BUS_GATE = 'Bus';
export const isBusGate = (gate: string) => gate.trim().toLowerCase() === 'bus';
/** ¿El QR es para otro lugar? Mismo criterio que private.wrong_place. */
export const wrongPlace = (e: DoorEntry, busGate: boolean): DoorReason | null => (!!e.bus === busGate ? null : e.bus ? 'es_bus' : 'no_es_bus');

/** QR firmados de la fecha (F7.2): modo y clave pública para comprobar los MC2 sin señal. */
export interface QrConfig { mode: 'no' | 'ambos' | 'solo'; publicKey: string | null }

/** Grupo a la espera de "¿cuántos entran?". */
export interface GroupInfo { passId: string; size: number; used: number; remaining: number }
export interface GroupAdmission { ticketId: string; at: string }

export type DoorReason = 'formato' | 'no_existe' | 'firma_invalida' | 'vencido' | 'usada' | 'anulada' | 'blacklist' | 'sin_permiso' | 'error' | 'almacenamiento' | 'horario' | 'otra_fiesta' | 'qr_viejo' | 'es_bus' | 'no_es_bus';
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

export async function checkOffline(raw: string, entries: Map<string, DoorEntry>, now = Date.now(), qr?: QrConfig, busGate = false): Promise<DoorVerdict> {
  if (raw.trim().startsWith('MC2.')) return checkSigned(raw, entries, now, qr, busGate);
  const token = parseToken(raw);
  if (!token) return { ok: false, reason: 'formato', offline: true };
  const e = entries.get(token.ticketId);
  if (!e) return { ok: false, reason: 'no_existe', offline: true };
  // Fecha "solo QR firmados": la lista ya no trae la clave del QR de siempre.
  if (qr?.mode === 'solo' || !e.verifyKey) return { ok: false, reason: 'qr_viejo', ticketId: e.ticketId, name: e.holderName, dni: e.holderDni, offline: true };
  let check = await verifyToken(token, e.verifyKey, now);
  // La base acepta la ventana actual ± 1 (relojes de celular adelantados): igual acá.
  if (check === 'vencido' && token.window === windowAt(now) + 1) check = 'valido';
  const who = { ticketId: e.ticketId, name: e.holderName, dni: e.holderDni };
  if (check === 'firma_invalida') return { ok: false, reason: 'firma_invalida', offline: true };
  if (check === 'vencido') return { ok: false, reason: 'vencido', ...who, offline: true };
  return afterCheck(e, entries, check === 'valido_fijo', now, busGate);
}

/** QR firmado por el servidor (MC2): firma Ed25519 con la clave pública + generación vigente de la lista. */
async function checkSigned(raw: string, entries: Map<string, DoorEntry>, now: number, qr?: QrConfig, busGate = false): Promise<DoorVerdict> {
  const t = parseSigned(raw);
  if (!t) return { ok: false, reason: 'formato', offline: true };
  const e = entries.get(t.ticketId);
  if (!e) return { ok: false, reason: 'no_existe', offline: true };
  // Generación distinta: QR de antes de transferir o repartir (o la lista es vieja: el texto pide actualizarla).
  if (!e.qrGen || e.qrGen !== t.gen) return { ok: false, reason: 'firma_invalida', offline: true };
  let r: 'valido' | 'firma_invalida' | 'sin_soporte' = 'sin_soporte';
  if (qr?.publicKey) r = await verifySigned(t, qr.publicKey);
  // Navegador sin Ed25519 (o lista sin clave pública): se compara la huella de la firma que trae la lista.
  if (r === 'sin_soporte') r = e.qrCheck && (await sigCheck(t.sig)) === e.qrCheck ? 'valido' : 'firma_invalida';
  if (r !== 'valido') return { ok: false, reason: 'firma_invalida', offline: true };
  return afterCheck(e, entries, true, now, busGate);
}

async function sigCheck(sig: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sig));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

function afterCheck(e: DoorEntry, entries: Map<string, DoorEntry>, fijo: boolean, now: number, busGate: boolean): DoorVerdict {
  const who = { ticketId: e.ticketId, name: e.holderName, dni: e.holderDni };
  const place = wrongPlace(e, busGate);
  if (place) return { ok: false, reason: place, ...who, offline: true };
  // Titular de un grupo: se muestra cuántos quedan y se elige cuántos entran.
  if ((e.passId ?? e.ticketId) === e.ticketId) {
    const g = groupInfo(entries.values(), e.ticketId);
    if (g.size > 1) {
      if (e.blocked) return { ok: false, reason: 'blacklist', ...who, offline: true };
      if (pastDeadline(e, now)) return { ok: false, reason: 'horario', ...who, offline: true };
      if (g.remaining === 0) return { ok: false, reason: 'usada', usedAt: e.usedAt, ...who, offline: true };
      return { ok: true, ...who, typeName: e.typeName, vip: e.vip, balanceDue: e.balanceDue, fijo, offline: true, group: { ...g, pending: true } };
    }
  }
  return admitOffline(e, fijo, now, busGate);
}

/** Ingreso con la entrada ya identificada (QR verificado o búsqueda por DNI). */
export function admitOffline(e: DoorEntry, fijo = false, now = Date.now(), busGate = false): DoorVerdict {
  const who = { ticketId: e.ticketId, name: e.holderName, dni: e.holderDni };
  const place = wrongPlace(e, busGate);
  if (place) return { ok: false, reason: place, ...who, offline: true };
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
  qr_viejo: 'QR viejo: esta fecha acepta solo el QR nuevo. Pedile que abra "Mis entradas" o el último mail, o buscalo por DNI.',
  es_bus: 'Es el pasaje del bus, no una entrada. Pedile el QR de su entrada.',
  no_es_bus: 'Es una entrada, no un pasaje del bus. Pedile el QR del bus.',
  otra_fiesta: 'QR de otra fecha: vale solo para la fiesta en la que se compró. No puede entrar hoy con este QR.',
};
