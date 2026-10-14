/**
 * Puerta real (plan 13 · C.2 / C.3).
 *  - Con señal: el QR lo verifica la base (check_in_token) y el ingreso queda registrado en el momento.
 *  - Sin señal (o si la base no responde en 4 s): se decide con la lista bajada antes de abrir
 *    (misma regla, ver offline.ts) y el ingreso queda en una cola en el celular.
 *  - La cola se sube sola al volver la señal (door_sync, sin duplicar). Si la misma entrada había
 *    entrado por otra puerta mientras no había señal, se avisa como "duplicado para revisar".
 * Todo queda guardado en el celular: recargar la página o quedarse sin batería no pierde ingresos.
 */
import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { admitOffline, checkOffline, groupInfo, groupMembers, type DoorEntry, type DoorReason, type DoorVerdict } from './offline';

const KEY = 'mc-door-v1';
const KIND: Record<DoorGuest['kind'], string> = { free: 'Lista free', descuento: 'Lista con descuento', free_consumicion: 'Free + consumición' };
const ONLINE_TIMEOUT = 4000;

interface Queued { ticket_id: string; at: string; gate: string }
export interface DoorGuest { guestId: string; name: string; dni: string; kind: 'free' | 'descuento' | 'free_consumicion'; validUntil: string | null; promoterName: string | null; checkedInAt: string | null }
interface QueuedGuest { guest_id: string; at: string; gate: string }
export interface Conflict { ticketId: string; name: string; reason: string; usedAt?: string | null }
interface Saved { eventId: string; savedAt: number; entries: DoorEntry[]; queue: Queued[]; conflicts: Conflict[]; device: string; gate: string; guests: DoorGuest[]; guestQueue: QueuedGuest[] }

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as Saved | null;
    if (v && v.eventId === activeEventId) return { ...v, conflicts: v.conflicts ?? [], guests: v.guests ?? [], guestQueue: v.guestQueue ?? [] };
  } catch { /* sin almacenamiento */ }
  return { eventId: activeEventId, savedAt: 0, entries: [], queue: [], conflicts: [], device: `cel-${Math.random().toString(36).slice(2, 8)}`, gate: 'Puerta 1', guests: [], guestQueue: [] };
}
let state = load();
let index = new Map(state.entries.map((e) => [e.ticketId, e]));
const listeners = new Set<() => void>();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* lleno: sigue en memoria */ }
  index = new Map(state.entries.map((e) => [e.ticketId, e]));
  snapshot = { ...state };
  listeners.forEach((fn) => fn());
}
let snapshot: Saved = { ...state };

async function rpc<T>(fn: string, body: unknown, timeout = 15000): Promise<T> {
  const token = await auth.accessToken();
  if (!token) throw Object.assign(new Error('Sin sesión'), { kind: 'auth' });
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('Sin permiso'), { kind: 'auth' });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = String((data as { message?: string })?.message || '');
    throw Object.assign(new Error(msg || 'Error'), { kind: /permiso/i.test(msg) ? 'auth' : 'server' });
  }
  return data as T;
}
const isNetwork = (e: unknown) => !(e as { kind?: string })?.kind;

/** Marca la entrada como usada en la lista local (para que el modo sin señal no la deje pasar de nuevo). */
function markUsed(ticketId: string, at: string) {
  const e = index.get(ticketId);
  if (!e) return;
  state.entries = state.entries.map((x) => (x.ticketId === ticketId ? { ...x, status: 'usada', usedAt: at } : x));
}

function fromServer(r: Record<string, any>, ticketId?: string): DoorVerdict {
  const e = ticketId ? index.get(ticketId) : undefined;
  if (r.ok && r.group) {
    return { ok: true, ticketId: r.pass_id ?? ticketId ?? '', name: r.name, dni: r.dni, typeName: r.type ?? e?.typeName, vip: !!r.vip, fijo: !!r.fijo, offline: false, manual: !!r.manual,
      group: { passId: r.pass_id, size: r.size, used: r.used, remaining: r.remaining, pending: !!r.pending, admitted: r.admitted } };
  }
  if (r.ok) return { ok: true, ticketId: ticketId ?? '', name: r.name, dni: r.dni, typeName: e?.typeName, vip: !!r.vip || !!e?.vip, fijo: !!r.fijo, offline: false, manual: !!r.manual };
  return { ok: false, reason: (r.reason as DoorReason) || 'error', ticketId, name: r.name ?? e?.holderName, dni: e?.holderDni, usedAt: r.used_at, offline: false };
}

export const door = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  get: () => snapshot,
  setGate(gate: string) { state.gate = gate.trim() || 'Puerta 1'; save(); },

  /** Baja (o actualiza) la lista para trabajar sin señal. Conviene hacerlo antes de abrir y cada tanto. */
  async download(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
    try {
      const [rows, guests] = await Promise.all([
        rpc<any[]>('door_list_v2', { p_event: activeEventId }, 30000),
        rpc<any[]>('door_guests', { p_event: activeEventId }, 30000),
      ]);
      const pendingGuests = new Map(state.guestQueue.map((q) => [q.guest_id, q.at]));
      state.guests = guests.map((g) => ({ guestId: g.guest_id, name: g.name, dni: g.dni, kind: g.kind, validUntil: g.valid_until, promoterName: g.promoter_name, checkedInAt: pendingGuests.get(g.guest_id) ?? g.checked_in_at }));
      // Lo que esta puerta marcó y todavía no subió sigue contando como usado.
      const pending = new Map(state.queue.map((q) => [q.ticket_id, q.at]));
      state.entries = rows.map((r) => ({
        ticketId: r.ticket_id, holderName: r.holder_name, holderDni: r.holder_dni, typeName: r.type_name,
        status: pending.has(r.ticket_id) ? 'usada' : r.status, blocked: !!r.blocked, verifyKey: r.verify_key,
        usedAt: pending.get(r.ticket_id) ?? r.used_at,
        passId: r.pass_id ?? r.ticket_id, vip: !!r.vip, deadline: r.deadline ?? null,
      }));
      state.savedAt = Date.now();
      save();
      return { ok: true, count: rows.length };
    } catch (e) {
      return { ok: false, error: (e as { kind?: string }).kind === 'auth' ? 'Tu usuario no tiene permiso de puerta.' : 'No se pudo bajar la lista. Revisá la señal y probá de nuevo.' };
    }
  },

  /** Escaneo: primero la base; si no hay señal, la lista del celular. */
  async scan(raw: string): Promise<DoorVerdict> {
    const ticketId = raw.split('.')[1];
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const r = await rpc<Record<string, any>>('pass_check', { p_token: raw, p_gate: state.gate, p_device: state.device }, ONLINE_TIMEOUT);
        const v = fromServer(r, ticketId);
        if (v.ok && !v.group) { markUsed(ticketId!, new Date().toISOString()); save(); }
        return v;
      } catch (e) {
        if (!isNetwork(e)) return { ok: false, reason: (e as { kind?: string }).kind === 'auth' ? 'sin_permiso' : 'error', offline: false };
      }
    }
    return this.recordOffline(await checkOffline(raw, index));
  },

  /** Grupo de la lista del celular (para la búsqueda por DNI del titular). */
  groupOf(passId: string) { return groupInfo(state.entries, passId); },

  /** Grupo: hacer entrar a `count` personas (después de escanear el QR del titular o buscarlo). */
  async enterGroup(passId: string, count: number): Promise<DoorVerdict> {
    const lead = index.get(passId);
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const r = await rpc<Record<string, any>>('pass_admit', { p_pass: passId, p_count: count, p_gate: state.gate, p_device: state.device }, ONLINE_TIMEOUT);
        const v = fromServer(r, passId);
        if (v.ok && v.group?.admitted) {
          const at = new Date().toISOString();
          for (const m of groupMembers(state.entries, passId).filter((e) => e.status === 'valida').slice(0, v.group.admitted)) markUsed(m.ticketId, at);
          save();
        }
        return v;
      } catch (e) {
        if (!isNetwork(e)) return { ok: false, reason: 'error', offline: false };
      }
    }
    // Sin señal: se marcan en el celular y se suben después (uno por persona).
    if (!lead) return { ok: false, reason: 'no_existe', offline: true };
    const free = groupMembers(state.entries, passId).filter((e) => e.status === 'valida');
    const first = admitOffline(free[0] ?? lead);
    if (!first.ok) return first;
    const k = Math.min(Math.max(count, 1), free.length);
    const at = new Date().toISOString();
    for (const m of free.slice(0, k)) { state.queue.push({ ticket_id: m.ticketId, at, gate: state.gate }); markUsed(m.ticketId, at); }
    save();
    void this.sync();
    const g = groupInfo(state.entries, passId);
    return { ok: true, ticketId: passId, name: lead.holderName, dni: lead.holderDni, typeName: lead.typeName, vip: lead.vip, fijo: false, offline: true, manual: true, group: { ...g, pending: false, admitted: k } };
  },

  /** Ingreso manual desde la búsqueda (QR ilegible o celular sin batería): controlar el DNI físico. */
  async admit(ticketId: string): Promise<DoorVerdict> {
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const r = await rpc<Record<string, any>>('door_admit', { p_ticket: ticketId, p_gate: state.gate, p_device: state.device }, ONLINE_TIMEOUT);
        const v = fromServer(r, ticketId);
        if (v.ok) { markUsed(ticketId, new Date().toISOString()); save(); }
        return v;
      } catch (e) {
        if (!isNetwork(e)) return { ok: false, reason: 'error', offline: false };
      }
    }
    const e = index.get(ticketId);
    if (!e) return { ok: false, reason: 'no_existe', offline: true };
    const v = admitOffline(e);
    return this.recordOffline(v.ok ? { ...v, manual: true } : v);
  },

  recordOffline(v: DoorVerdict): DoorVerdict {
    if (v.ok) {
      const at = new Date().toISOString();
      state.queue.push({ ticket_id: v.ticketId, at, gate: state.gate });
      markUsed(v.ticketId, at);
      save();
      void this.sync();
    }
    return v;
  },

  /** Sube los ingresos hechos sin señal. Devuelve cuántos subió. */
  async sync(): Promise<number> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    // Invitados ingresados sin señal: se suben uno por uno con la hora real del ingreso.
    for (const q of [...state.guestQueue]) {
      try { await rpc('guest_admit', { p_guest: q.guest_id, p_gate: q.gate, p_at: q.at }, 10000); state.guestQueue = state.guestQueue.filter((x) => x !== q); save(); }
      catch (e) { if (isNetwork(e)) break; state.guestQueue = state.guestQueue.filter((x) => x !== q); save(); }
    }
    if (!state.queue.length) return 0;
    const batch = state.queue.slice(0, 200);
    try {
      const r = await rpc<{ ok: number; conflicts: { ticket_id: string; reason: string; name?: string; used_at?: string }[] }>(
        'door_sync', { p_items: batch.map(({ ticket_id, at }) => ({ ticket_id, at })), p_gate: state.gate, p_device: state.device }, 20000);
      const sent = new Set(batch.map((q) => `${q.ticket_id}|${q.at}`));
      state.queue = state.queue.filter((q) => !sent.has(`${q.ticket_id}|${q.at}`));
      if (r.conflicts?.length) {
        state.conflicts = [...r.conflicts.map((c) => ({ ticketId: c.ticket_id, name: c.name || index.get(c.ticket_id)?.holderName || 'Entrada', reason: c.reason, usedAt: c.used_at })), ...state.conflicts].slice(0, 50);
      }
      save();
      return batch.length;
    } catch { return 0; }
  },

  clearConflicts() { state.conflicts = []; save(); },

  /** Ingreso de alguien de una lista de invitados (con señal: la base controla horario y bloqueos). */
  async admitGuest(guestId: string): Promise<DoorVerdict & { guestDetail?: string }> {
    const g = state.guests.find((x) => x.guestId === guestId);
    const detail = g ? `${KIND[g.kind]}${g.promoterName ? ` · lista de ${g.promoterName.split(' ')[0]}` : ''}` : undefined;
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const r = await rpc<Record<string, any>>('guest_admit', { p_guest: guestId, p_gate: state.gate }, ONLINE_TIMEOUT);
        if (r.ok) { this.markGuest(guestId, new Date().toISOString()); return { ok: true, ticketId: guestId, name: r.name, dni: r.dni, typeName: detail, fijo: false, offline: false, manual: true }; }
        return { ok: false, reason: r.reason === 'fuera_de_horario' ? 'vencido' : (r.reason as DoorReason) || 'error', name: r.name ?? g?.name, dni: g?.dni, usedAt: r.used_at, offline: false, ...(r.reason === 'fuera_de_horario' ? { guestDetail: `La lista vencía ${r.valid_until}` } : {}) };
      } catch (e) {
        if (!isNetwork(e)) return { ok: false, reason: 'error', offline: false };
      }
    }
    if (!g) return { ok: false, reason: 'no_existe', offline: true };
    if (g.checkedInAt) return { ok: false, reason: 'usada', name: g.name, dni: g.dni, usedAt: g.checkedInAt, offline: true };
    const at = new Date().toISOString();
    state.guestQueue.push({ guest_id: guestId, at, gate: state.gate });
    this.markGuest(guestId, at);
    return { ok: true, ticketId: guestId, name: g.name, dni: g.dni, typeName: detail, fijo: false, offline: true, manual: true };
  },
  markGuest(guestId: string, at: string) { state.guests = state.guests.map((x) => (x.guestId === guestId ? { ...x, checkedInAt: at } : x)); save(); },

  searchGuests(term: string): DoorGuest[] {
    const t = term.trim().toLowerCase().replace(/\./g, '');
    if (t.length < 2) return [];
    return state.guests.filter((g) => g.dni.includes(t) || g.name.toLowerCase().includes(t)).slice(0, 5);
  },

  search(term: string): DoorEntry[] {
    const t = term.trim().toLowerCase().replace(/\./g, '');
    if (t.length < 2) return [];
    const out: DoorEntry[] = [];
    for (const e of state.entries) {
      if ((e.passId ?? e.ticketId) !== e.ticketId) continue;   // acompañantes: se entra por el titular
      if (e.holderDni.replace(/\./g, '').includes(t) || e.holderName.toLowerCase().includes(t)) out.push(e);
      if (out.length >= 8) break;
    }
    return out;
  },
};

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void door.sync(); });
  setInterval(() => { if (navigator.onLine) void door.sync(); }, 20_000);
}
