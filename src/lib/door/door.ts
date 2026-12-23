/**
 * Puerta real (plan 13 · C.2 / C.3).
 *  - Con señal: el QR lo verifica la base (door_admit) y el ingreso queda registrado en el momento.
 *  - Sin señal (o si la base no responde en 4 s): se decide con la lista bajada antes de abrir
 *    (misma regla, ver offline.ts) y el ingreso queda en una cola en el celular.
 *  - La cola se sube sola al volver la señal (door_sync, sin duplicar). Si la misma entrada había
 *    entrado por otra puerta mientras no había señal, se avisa como "duplicado para revisar".
 * Todo queda guardado en el celular (IndexedDB, ver durable.ts): recargar la página o quedarse sin batería no pierde ingresos.
 */
import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth, authStore } from '@/lib/data/auth';
import { durable } from './durable';
import { admitOffline, applyConfirmedGroupAdmissions, checkOffline, groupInfo, groupMembers, placeOf, placeOfGate, shouldRecordOffline, type DoorEntry, type DoorReason, type DoorVerdict, type QrConfig } from './offline';

const KEY = 'mc-door-v1';
const DEVICE_KEY = 'mc-staff-device-v1';
const MIGRATION_KEY = `${KEY}:migration`;
const ONLINE_TIMEOUT = 4000;
// Tras una falla de red, durante este rato se usa directo la lista del celular: en la fila no se espera el timeout en cada QR.
const OFFLINE_HOLD_MS = 60_000;
let offlineUntil = 0;

interface Queued { ticket_id: string; at: string; gate: string }
interface Conflict { ticketId: string; name: string; reason: string; usedAt?: string | null }
interface Saved { eventId: string; userId?: string; savedAt: number; entries: DoorEntry[]; queue: Queued[]; conflicts: Conflict[]; device: string; gate: string;
  /** Nombre de esta puerta antes de pasar a controlar un adicional, para volver al mismo. */
  lastGate?: string;
  /** QR firmados (F7.2): modo de la fecha y clave pública, bajados con la lista. */
  qr?: QrConfig }

function newDevice(): string {
  const created = `cel-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved) return saved;
    localStorage.setItem(DEVICE_KEY, created);
  } catch { /* sin almacenamiento */ }
  return created;
}
function fresh(userId?: string): Saved {
  return { eventId: activeEventId, userId, savedAt: 0, entries: [], queue: [], conflicts: [], device: newDevice(), gate: 'Puerta 1' };
}
function userKey(userId: string) { return `${KEY}:${activeEventId}:${userId}`; }
function parseSaved(raw: string | null, userId?: string): Saved | null {
  try {
    const value = JSON.parse(raw || 'null') as Saved | null;
    if (!value || value.eventId !== activeEventId || (userId && value.userId && value.userId !== userId)) return null;
    return { ...value, userId: userId ?? value.userId, conflicts: value.conflicts ?? [], device: value.device || newDevice() };
  } catch { return null; }
}
function readSaved(key: string, userId?: string): Saved | null {
  try { return parseSaved(durable.get(key), userId); } catch { return null; }
}
function mergeSaved(target: Saved, legacy: Saved, userId: string): Saved {
  const queue = [...target.queue];
  const queued = new Set(queue.map((item) => `${item.ticket_id}|${item.at}`));
  for (const item of legacy.queue) {
    const id = `${item.ticket_id}|${item.at}`;
    if (!queued.has(id)) { queued.add(id); queue.push(item); }
  }
  const conflicts = [...target.conflicts];
  const conflicted = new Set(conflicts.map((item) => `${item.ticketId}|${item.reason}|${item.usedAt ?? ''}`));
  for (const item of legacy.conflicts) {
    const id = `${item.ticketId}|${item.reason}|${item.usedAt ?? ''}`;
    if (!conflicted.has(id)) { conflicted.add(id); conflicts.push(item); }
  }
  const pending = new Map(queue.map((item) => [item.ticket_id, item.at]));
  const entries = (target.savedAt >= legacy.savedAt ? target.entries : legacy.entries).map((entry) => {
    const at = pending.get(entry.ticketId);
    return at ? { ...entry, status: 'usada' as const, usedAt: at } : entry;
  });
  const qr = target.savedAt >= legacy.savedAt ? target.qr : legacy.qr;
  return { ...target, userId, savedAt: Math.max(target.savedAt, legacy.savedAt), entries, queue, conflicts: conflicts.slice(0, 50), qr };
}
function migrateLegacy(userId: string, targetKey: string): Saved | null {
  const target = readSaved(targetKey, userId);
  const legacy = readSaved(KEY);
  if (!legacy || (legacy.userId && legacy.userId !== userId)) return target;
  try {
    const claimedBy = durable.get(MIGRATION_KEY);
    if (claimedBy && claimedBy !== targetKey) return target;
    if (!claimedBy) durable.set(MIGRATION_KEY, targetKey);
    const migrated = target ? mergeSaved(target, legacy, userId) : { ...legacy, userId };
    durable.set(targetKey, JSON.stringify(migrated));
    try {
      durable.remove(KEY);
      if (legacy.device) localStorage.setItem(DEVICE_KEY, legacy.device);
    } catch { /* se vuelve a fusionar sin duplicar al próximo inicio */ }
    return migrated;
  } catch { return null; }
}
let scopeKey: string | null = null;
let state = fresh();
let index = new Map(state.entries.map((e) => [e.ticketId, e]));
const listeners = new Set<() => void>();
function publish() {
  index = new Map(state.entries.map((e) => [e.ticketId, e]));
  snapshot = { ...state };
  listeners.forEach((fn) => fn());
}
function save(saved = state, key = scopeKey, notify = true): boolean {
  if (!key || !saved.userId) { if (notify) publish(); return false; }
  try { durable.set(key, JSON.stringify(saved)); }
  catch { publish(); return false; }
  if (notify) publish();
  return true;
}
function cloneState(): Saved {
  return { ...state, entries: [...state.entries], queue: [...state.queue], conflicts: [...state.conflicts] };
}
function restore(previous: Saved) { state = previous; publish(); }
let snapshot: Saved = { ...state };
let syncing = false;
// Si la grabación en el celular falla después (sin espacio), la pantalla lo muestra.
durable.subscribe(() => listeners.forEach((fn) => fn()));
// Se empieza a cargar lo guardado apenas se abre la app, antes de que se vincule la cuenta.
if (typeof window !== 'undefined') void durable.ready();
/** Cuenta a vincular cuando termine de cargar lo guardado (undefined: ninguna pendiente). */
let pendingBind: string | null | undefined;
/** ¿Lo último que se guardó quedó grabado de verdad? (con IndexedDB la grabación termina un instante después) */
/** Los ingresos sin señal se graban de a uno: si el celular se llena, deshacer uno no se lleva puesto al otro. */
let offlineChain: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = offlineChain.then(fn, fn);
  offlineChain = run.catch(() => undefined);
  return run;
}
async function stored(key = scopeKey): Promise<boolean> {
  await durable.flush();
  return !key || !durable.failed(key);
}
/** Se cumple cuando la cuenta pedida ya quedó vinculada: bajar la lista, escanear y subir esperan esto. */
let bound: Promise<void> = Promise.resolve();

async function rpc<T>(fn: string, body: unknown, timeout = 15000, expectedUserId = state.userId): Promise<T> {
  if (!expectedUserId || authStore.snapshot()?.id !== expectedUserId) throw Object.assign(new Error('Sin sesión'), { kind: 'auth' });
  const token = await auth.accessToken();
  if (authStore.snapshot()?.id !== expectedUserId) throw Object.assign(new Error('Sin sesión'), { kind: 'auth' });
  // Sesión local vigente pero sin poder renovar el token (típico sin señal real): se trata como falta de red, no como falta de permiso.
  if (!token) throw Object.assign(new Error('No se pudo renovar la sesión'), { kind: 'token' });
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('Sin permiso'), { kind: 'auth' });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Sin permiso en la puerta llega como 42501 = HTTP 403 (arriba). Cualquier otro error es del servidor.
    const msg = String((data as { message?: string })?.message || '');
    throw Object.assign(new Error(msg || 'Error'), { kind: 'server' });
  }
  return data as T;
}
/** Por qué no se están subiendo los ingresos cuando NO es falta de señal (permiso sacado, error del servidor). Vacío si todo va bien. */
let syncProblem = '';
function setSyncProblem(next: string) { if (next === syncProblem) return; syncProblem = next; listeners.forEach((fn) => fn()); }
const isNetwork = (e: unknown) => { const kind = (e as { kind?: string })?.kind; return !kind || kind === 'token'; };

/** Marca la entrada como usada en la lista local (para que el modo sin señal no la deje pasar de nuevo). */
/** Ingresos marcados mientras se está bajando la lista: la respuesta del servidor se tomó antes y no los trae. */
let usedDuringDownload: Map<string, string> | null = null;
function markUsed(ticketId: string, at: string) {
  usedDuringDownload?.set(ticketId, at);
  const e = index.get(ticketId);
  if (!e) return;
  state.entries = state.entries.map((x) => (x.ticketId === ticketId ? { ...x, status: 'usada', usedAt: at } : x));
}

function fromServer(r: Record<string, any>, ticketId?: string): DoorVerdict {
  const e = ticketId ? index.get(ticketId) : undefined;
  if (r.ok && r.group) {
    const admissions = Array.isArray(r.admissions)
      ? r.admissions.filter((a: any) => typeof a?.ticket_id === 'string' && typeof a?.at === 'string')
          .map((a: any) => ({ ticketId: a.ticket_id as string, at: a.at as string }))
      : undefined;
    return { ok: true, ticketId: r.pass_id ?? ticketId ?? '', name: r.name, dni: r.dni, typeName: r.type ?? e?.typeName, vip: !!r.vip, balanceDue: Number(r.balance_due ?? e?.balanceDue ?? 0), fijo: !!r.fijo, offline: false, manual: !!r.manual,
      group: { passId: r.pass_id, size: r.size, used: r.used, remaining: r.remaining, pending: !!r.pending, admitted: r.admitted, admissions } };
  }
  if (r.ok) return { ok: true, ticketId: ticketId ?? '', name: r.name, dni: r.dni, typeName: r.type ?? e?.typeName, vip: !!r.vip || !!e?.vip, balanceDue: Number(r.balance_due ?? e?.balanceDue ?? 0), fijo: !!r.fijo, offline: false, manual: !!r.manual };
  return { ok: false, reason: (r.reason as DoorReason) || 'error', ticketId, name: r.name ?? e?.holderName, dni: e?.holderDni, usedAt: r.used_at, offline: false };
}

export const door = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  get: () => snapshot,
  problem: () => syncProblem || durable.problem(),
  bindUser(userId: string | null) {
    // Antes de tener lo guardado no se lee ni se escribe nada: se vincula apenas esté (la última cuenta pedida gana).
    if (!durable.isReady()) {
      const first = pendingBind === undefined;
      pendingBind = userId;
      if (first) bound = durable.ready().then(() => { const next = pendingBind ?? null; pendingBind = undefined; door.bindUser(next); });
      return;
    }
    if (!userId) {
      scopeKey = null;
      state = fresh();
      publish();
      return;
    }
    if (state.userId === userId && scopeKey === userKey(userId)) return;
    const nextKey = userKey(userId);
    scopeKey = nextKey;
    state = migrateLegacy(userId, nextKey) ?? readSaved(nextKey, userId) ?? fresh(userId);
    // Lo que quedó en localStorage para esta cuenta con la clave ya en IndexedDB se fusiona sin duplicar.
    const left = parseSaved(durable.leftover(nextKey), userId);
    if (left) state = mergeSaved(state, left, userId);
    if (save() && left) durable.dropLeftover(nextKey);
  },
  setGate(gate: string) {
    const previous = state.gate, last = state.lastGate;
    state.gate = gate.trim() || 'Puerta 1';
    if (placeOfGate(state.gate) !== 'puerta' && placeOfGate(previous) === 'puerta') state.lastGate = previous;
    if (save()) return true;
    state.gate = previous; state.lastGate = last; publish(); return false;
  },

  /** Baja (o actualiza) la lista para trabajar sin señal. Conviene hacerlo antes de abrir y cada tanto. */
  async download(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
    await bound;
    const seen = new Map<string, string>();
    usedDuringDownload = seen;
    try {
      const [rows, qr] = await Promise.all([
        rpc<any[]>('door_list_v5', { p_event: activeEventId }, 30000),
        rpc<{ mode?: string; public_key?: string | null }>('door_qr_config', { p_event: activeEventId }, 30000),
      ]);
      const previous = cloneState();
      // Lo que esta puerta marcó y todavía no subió sigue contando como usado, igual que lo que se escaneó con señal
      // mientras la lista se estaba bajando (el servidor la armó antes de esos ingresos).
      const pending = new Map([...seen, ...state.queue.map((q): [string, string] => [q.ticket_id, q.at])]);
      state.entries = rows.map((r) => ({
        ticketId: r.ticket_id, holderName: r.holder_name, holderDni: r.holder_dni, typeName: r.type_name,
        status: pending.has(r.ticket_id) ? 'usada' : r.status, blocked: !!r.blocked, verifyKey: r.verify_key ?? null, qrGen: r.qr_gen ?? undefined, qrCheck: r.qr_check ?? null,
        usedAt: pending.get(r.ticket_id) ?? r.used_at,
        passId: r.pass_id ?? r.ticket_id, vip: !!r.vip, deadline: r.deadline ?? null, balanceDue: Number(r.balance_due ?? 0), place: r.place ?? 'puerta',
      }));
      state.qr = { mode: qr?.mode === 'no' || qr?.mode === 'solo' ? qr.mode : 'ambos', publicKey: qr?.public_key ?? null };
      state.savedAt = Date.now();
      if (!save() || !(await stored())) {
        restore(previous); save();
        return { ok: false, error: 'El celular no tiene espacio para guardar la lista. Liberá espacio del navegador y probá de nuevo.' };
      }
      return { ok: true, count: rows.length };
    } catch (e) {
      return { ok: false, error: (e as { kind?: string }).kind === 'auth' ? 'Tu usuario no tiene permiso de puerta.' : 'No se pudo bajar la lista. Revisá la señal y probá de nuevo.' };
    } finally { usedDuringDownload = null; }
  },

  /** Escaneo: primero la base; si no hay señal, la lista del celular. */
  async scan(raw: string): Promise<DoorVerdict> {
    await bound;
    const ticketId = raw.split('.')[1];
    if ((typeof navigator === 'undefined' || navigator.onLine !== false) && Date.now() >= offlineUntil) {
      try {
        const r = await rpc<Record<string, any>>('pass_check', { p_token: raw, p_gate: state.gate, p_device: state.device }, ONLINE_TIMEOUT);
        offlineUntil = 0;
        const v = fromServer(r, ticketId);
        if (v.ok && !v.group) { markUsed(ticketId!, new Date().toISOString()); save(); }
        return v;
      } catch (e) {
        if (!isNetwork(e)) return { ok: false, reason: (e as { kind?: string }).kind === 'auth' ? 'sin_permiso' : 'error', offline: false };
        offlineUntil = Date.now() + OFFLINE_HOLD_MS;
      }
    }
    return this.recordOfflineSaved(await checkOffline(raw, index, Date.now(), state.qr, placeOfGate(state.gate)));
  },

  /** Grupo de la lista del celular (para la búsqueda por DNI del titular). */
  groupOf(passId: string) { return groupInfo(state.entries, passId); },

  /** Grupo: hacer entrar a `count` personas (después de escanear el QR del titular o buscarlo). */
  async enterGroup(passId: string, count: number): Promise<DoorVerdict> {
    await bound;
    const lead = index.get(passId);
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const r = await rpc<Record<string, any>>('pass_admit', { p_pass: passId, p_count: count, p_gate: state.gate, p_device: state.device }, ONLINE_TIMEOUT);
        const v = fromServer(r, passId);
        if (v.ok && v.group?.admitted) {
          if (v.group.admissions?.length === v.group.admitted) {
            state.entries = applyConfirmedGroupAdmissions(state.entries, passId, v.group.admissions);
            save();
          } else {
            // Contrato viejo o respuesta incompleta: bajar la verdad de la base.
            void this.download();
          }
        }
        return v;
      } catch (e) {
        if (!isNetwork(e)) return { ok: false, reason: 'error', offline: false };
      }
    }
    // Sin señal: se marcan en el celular y se suben después (uno por persona).
    if (!lead) return { ok: false, reason: 'no_existe', offline: true };
    return oneAtATime(async (): Promise<DoorVerdict> => {
      const free = groupMembers(state.entries, passId).filter((e) => e.status === 'valida');
      const first = admitOffline(free[0] ?? lead, false, Date.now(), placeOfGate(state.gate));
      if (!first.ok) return first;
      const k = Math.min(Math.max(count, 1), free.length);
      const at = new Date().toISOString();
      const previous = cloneState();
      for (const m of free.slice(0, k)) { state.queue.push({ ticket_id: m.ticketId, at, gate: state.gate }); markUsed(m.ticketId, at); }
      if (!save() || !(await stored())) {
        restore(previous); save();
        return { ok: false, reason: 'almacenamiento', name: lead.holderName, dni: lead.holderDni, offline: true };
      }
      void this.sync();
      const g = groupInfo(state.entries, passId);
      return { ok: true, ticketId: passId, name: lead.holderName, dni: lead.holderDni, typeName: lead.typeName, vip: lead.vip, balanceDue: lead.balanceDue, fijo: false, offline: true, manual: true, group: { ...g, pending: false, admitted: k } };
    });
  },

  /** Ingreso manual desde la búsqueda (QR ilegible o celular sin batería): controlar el DNI físico. */
  async admit(ticketId: string): Promise<DoorVerdict> {
    await bound;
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
    const v = admitOffline(e, false, Date.now(), placeOfGate(state.gate));
    return this.recordOfflineSaved(v.ok ? { ...v, manual: true } : v);
  },

  /** Como recordOffline, pero solo dice "pasa" cuando el ingreso quedó grabado en el celular. */
  async recordOfflineSaved(v: DoorVerdict): Promise<DoorVerdict> {
    if (!shouldRecordOffline(v)) return v;
    return oneAtATime(async () => {
      const previous = cloneState();
      const out = this.recordOffline(v, false);
      if (out.ok && !(await stored())) {
        restore(previous); save();
        return { ok: false, reason: 'almacenamiento', ticketId: v.ticketId, name: v.name, dni: v.dni, offline: true } as DoorVerdict;
      }
      if (out.ok) void this.sync(); // se sube recién cuando quedó grabado en el celular
      return out;
    });
  },

  recordOffline(v: DoorVerdict, upload = true): DoorVerdict {
    if (shouldRecordOffline(v)) {
      const previous = cloneState();
      const at = new Date().toISOString();
      state.queue.push({ ticket_id: v.ticketId, at, gate: state.gate });
      markUsed(v.ticketId, at);
      if (!save()) {
        restore(previous);
        return { ok: false, reason: 'almacenamiento', ticketId: v.ticketId, name: v.name, dni: v.dni, offline: true };
      }
      if (upload) void this.sync();
    }
    return v;
  },

  /** Sube los ingresos hechos sin señal. Devuelve cuántos subió. */
  async sync(): Promise<number> {
    await bound;
    if (!state.userId || !scopeKey) return 0;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    if (!state.queue.length) return 0;
    if (syncing) return 0;
    syncing = true;
    // De a tandas de 200, seguidas, hasta vaciar la cola (con 500 pendientes, antes tardaba 40 s más en subir todo).
    try {
      let total = 0;
      for (let round = 0; round < 50; round++) {
        const n = await this.syncNow();
        total += n;
        if (!n || !state.queue.length) break;
      }
      return total;
    } finally { syncing = false; }
  },
  async syncNow(): Promise<number> {
    const expectedUserId = state.userId;
    const expectedScope = scopeKey;
    if (!expectedUserId || !expectedScope || authStore.snapshot()?.id !== expectedUserId) return 0;
    const scopedState = state;
    const scopedIndex = new Map(scopedState.entries.map((e) => [e.ticketId, e]));
    const gate = scopedState.queue[0]?.gate;
    if (!gate) return 0;
    const batch = scopedState.queue.filter((q) => q.gate === gate).slice(0, 200);
    try {
      const r = await rpc<{ ok: number; conflicts: { ticket_id: string; reason: string; name?: string; used_at?: string }[] }>(
        'door_sync', { p_items: batch.map(({ ticket_id, at }) => ({ ticket_id, at })), p_gate: gate, p_device: scopedState.device }, 20000, expectedUserId);
      const sent = new Set(batch.map((q) => `${q.ticket_id}|${q.at}`));
      const latest = scopeKey === expectedScope ? state : readSaved(expectedScope, expectedUserId);
      if (!latest) return 0;
      latest.queue = latest.queue.filter((q) => !sent.has(`${q.ticket_id}|${q.at}`));
      if (r.conflicts?.length) {
        latest.conflicts = [...r.conflicts.map((c) => ({ ticketId: c.ticket_id, name: c.name || scopedIndex.get(c.ticket_id)?.holderName || 'Entrada', reason: c.reason, usedAt: c.used_at })), ...latest.conflicts].slice(0, 50);
      }
      if (scopeKey === expectedScope) { state = latest; save(); }
      else save(latest, expectedScope, false);
      setSyncProblem('');
      return batch.length;
    } catch (e) {
      // Sin señal se reintenta en silencio; un permiso sacado o un rechazo del servidor no se arregla esperando: hay que avisar.
      if (!isNetwork(e)) setSyncProblem((e as { kind?: string }).kind === 'auth'
        ? 'Tu usuario ya no tiene permiso de puerta: los ingresos de este celular no se están subiendo. Avisale a un dueño.'
        : 'El sistema rechazó los ingresos pendientes de este celular. Avisale a un dueño.');
      return 0;
    }
  },

  clearConflicts() { state.conflicts = []; save(); },

  search(term: string): DoorEntry[] {
    const t = term.trim().toLowerCase().replace(/\./g, '');
    if (t.length < 2) return [];
    const out: DoorEntry[] = [];
    const here = placeOfGate(state.gate);
    for (const e of state.entries) {
      if (placeOf(e) !== here) continue; // cada puesto busca solo lo suyo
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
