/**
 * Consultas por pantalla (plan de escalado F5.2; D4 opción b: hook propio, sin biblioteca).
 *
 * Cada pantalla pide solo lo suyo con `useQuery(clave, pedido, { tablas })` en vez de leer el store de "toda la base":
 *  - Un mismo pedido en vuelo se comparte entre componentes (misma clave = un solo pedido).
 *  - Lo último que se vio queda en memoria y, con `persist`, en el dispositivo (IndexedDB, 12 h): al volver a la
 *    pantalla se muestra al instante y se actualiza por detrás.
 *  - Se vuelve a pedir cuando la base avisa que cambió alguna de sus tablas (canal en vivo, F2.3) o, de respaldo, cada
 *    tanto (`useLiveRefresh`).
 *  - Si nadie mira una consulta, su pedido se cancela. Si falla, se conserva lo último que se vio junto con el error.
 *  - Al cambiar de cuenta se borra todo (memoria y dispositivo). Cada fecha (y la fiesta de prueba) guarda lo suyo.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { activeEventId } from '@/config/supabase';
import { authStore } from '@/lib/data/auth';
import { useLiveRefresh } from '@/lib/realtime/changes';
import type { Result } from '@/lib/domain/types';

export interface QueryState<T> {
  data?: T;
  error: string;
  code?: string;
  loading: boolean;
  /** Cuándo llegó `data` (ms). 0 si nunca. */
  at: number;
  /** `data` viene de la copia del dispositivo y todavía no se confirmó con la base. */
  fromDisk: boolean;
}
export type Fetcher<T> = (signal: AbortSignal) => Promise<Result<T>>;
export interface QueryOptions { persist?: boolean }

interface Entry {
  snap: QueryState<unknown>;
  subs: Set<() => void>;
  fn?: Fetcher<unknown>;
  persist?: boolean;
  promise?: Promise<void>;
  ctrl?: AbortController;
  again?: boolean;
  gc?: ReturnType<typeof setTimeout>;
}

const EMPTY: QueryState<never> = { error: '', loading: false, at: 0, fromDisk: false };
const entries = new Map<string, Entry>();
const DISK_MAX_AGE = 12 * 3600e3;

function entry(key: string): Entry {
  let e = entries.get(key);
  if (!e) { e = { snap: EMPTY, subs: new Set() }; entries.set(key, e); }
  return e;
}
function patch(key: string, next: Partial<QueryState<unknown>>) { patchEntry(entry(key), next); }
function patchEntry(e: Entry, next: Partial<QueryState<unknown>>) {
  e.snap = { ...e.snap, ...next };
  e.subs.forEach((fn) => fn());
}
/** Suelta el pedido en vuelo (su respuesta ya no se va a escribir en ningún lado). */
function release(e: Entry) {
  e.ctrl?.abort();
  e.promise = undefined; e.ctrl = undefined; e.again = false;
}

// --- Copia en el dispositivo -------------------------------------------------------------------------------------
export interface Disk { get(k: string): Promise<unknown>; set(k: string, v: unknown): Promise<void>; clear(): Promise<void> }

function idbDisk(): Disk | null {
  if (typeof indexedDB === 'undefined') return null;
  let db: Promise<IDBDatabase> | null = null;
  const open = () => db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('mc-consultas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('q');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const run = async <R>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<R>) => {
    const d = await open();
    return new Promise<R>((resolve, reject) => {
      const q = op(d.transaction('q', mode).objectStore('q'));
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  };
  return {
    get: (k) => run('readonly', (s) => s.get(k)),
    set: (k, v) => run('readwrite', (s) => s.put(v, k)).then(() => undefined),
    clear: () => run('readwrite', (s) => s.clear()).then(() => undefined),
  };
}
let disk: Disk | null = idbDisk();
/** Para las pruebas (o para apagar la copia en el dispositivo con `null`). */
export function setDisk(d: Disk | null) { disk = d; }

const userId = () => authStore.snapshot()?.id ?? '';
const diskKey = (key: string, user = userId()) => `${user}@${activeEventId}|${key}`;

async function loadFromDisk(key: string) {
  const e = entry(key);
  const user = userId();
  const saved = await disk?.get(diskKey(key, user)).catch(() => null) as { at?: number; data?: unknown } | null | undefined;
  // Solo si sigue siendo la misma cuenta y la base todavía no contestó: nunca pisa algo más nuevo ni ajeno.
  if (entries.get(key) !== e || userId() !== user || !saved?.at || Date.now() - saved.at > DISK_MAX_AGE || e.snap.at) return;
  patchEntry(e, { data: saved.data, at: saved.at, fromDisk: true });
}

// --- Pedidos -----------------------------------------------------------------------------------------------------
/** Pide (o se suma al pedido en vuelo). Con `force` y un pedido en vuelo, vuelve a pedir apenas termine. */
export function fetchQuery<T>(key: string, fn: Fetcher<T>, opts: QueryOptions & { force?: boolean } = {}): Promise<void> {
  const e = entry(key);
  e.fn = fn as Fetcher<unknown>;
  e.persist = opts.persist;
  if (e.promise) { if (opts.force) e.again = true; return e.promise; }
  const ctrl = new AbortController();
  // La cuenta y la entrada se fijan al empezar: si cambian mientras tanto, la respuesta se descarta.
  const dk = diskKey(key);
  const current = () => entries.get(key) === e && e.ctrl === ctrl && !ctrl.signal.aborted;
  e.ctrl = ctrl;
  patchEntry(e, { loading: true });
  const promise = (async () => {
    let r: Result<T>;
    try { r = await fn(ctrl.signal); } catch { r = { ok: false, error: 'No se pudo cargar. Probá de nuevo.' }; }
    if (!current()) return;
    if (r.ok) {
      const at = Date.now();
      patchEntry(e, { data: r.value, error: '', code: undefined, loading: false, at, fromDisk: false });
      if (e.persist) void disk?.set(dk, { at, data: r.value }).catch(() => undefined);
    } else if (r.code === 'ABORT') patchEntry(e, { loading: false });
    else patchEntry(e, { error: r.error, code: r.code, loading: false });
  })().finally(() => {
    if (e.ctrl !== ctrl) return; // ya se soltó (nadie miraba o se borró todo)
    e.promise = undefined; e.ctrl = undefined;
    if (e.again && e.fn && entries.get(key) === e) { e.again = false; void fetchQuery(key, e.fn, { persist: e.persist }); }
  });
  e.promise = promise;
  return promise;
}

/** Vuelve a pedir las consultas que alguien está mirando cuya clave empieza con `prefix` (después de guardar algo). */
export function invalidate(prefix = ''): Promise<void> {
  const runs: Promise<void>[] = [];
  for (const [key, e] of entries) {
    if (!key.startsWith(prefix)) continue;
    if (e.subs.size && e.fn) runs.push(fetchQuery(key, e.fn, { persist: e.persist, force: true }));
    else patch(key, { at: 0 }); // nadie la mira: se pide de nuevo al volver
  }
  return Promise.all(runs).then(() => undefined);
}

/** Se anota para enterarse de los cambios de una consulta; devuelve cómo borrarse. */
export function subscribeQuery(key: string, fn: () => void) {
  const e = entry(key);
  e.subs.add(fn);
  if (e.gc) { clearTimeout(e.gc); e.gc = undefined; }
  return () => {
    e.subs.delete(fn);
    if (e.subs.size) return;
    // Nadie la mira: se cancela y se suelta el pedido (si alguien vuelve, pide de nuevo en vez de sumarse al cancelado).
    if (e.ctrl) { release(e); e.snap = { ...e.snap, loading: false }; }
    // Y si nadie vuelve en 5 min, se libera la memoria.
    if (e.gc) clearTimeout(e.gc);
    e.gc = setTimeout(() => { e.gc = undefined; if (!e.subs.size && !e.promise && entries.get(key) === e) entries.delete(key); }, 5 * 60e3);
  };
}

/** Lo último de una consulta (sin pedir nada). */
export const getQuery = <T,>(key: string) => (entries.get(key)?.snap ?? EMPTY) as QueryState<T>;

/** Borra todo (al salir o cambiar de cuenta). Las pantallas abiertas quedan vacías y vuelven a pedir. */
export function clearQueries() {
  for (const [key, e] of [...entries]) {
    release(e);
    if (!e.subs.size) { entries.delete(key); continue; }
    patchEntry(e, EMPTY);
    // Sin sesión (salió) no se vuelve a pedir: la pantalla se va igual.
    if (e.fn && userId()) void fetchQuery(key, e.fn, { persist: e.persist });
  }
  void disk?.clear().catch(() => undefined);
}

if (typeof window !== 'undefined') {
  let user = authStore.snapshot()?.id ?? null;
  authStore.subscribe(() => {
    const next = authStore.snapshot()?.id ?? null;
    if (next !== user) { if (user) clearQueries(); user = next; }
  });
}

// --- Hook --------------------------------------------------------------------------------------------------------
export interface UseQueryOptions extends QueryOptions {
  /** Tablas que muestra: si cambian, se vuelve a pedir. */
  tables?: string[];
  /** Volver a pedir al volver a la ventana (foco), como hacía el store de "toda la base". */
  refetchOnFocus?: boolean;
  /** Respaldo sin canal en vivo (ms). */
  fallbackMs?: number;
  /** Si lo último tiene menos de esto (ms), no se vuelve a pedir al montar. Por defecto siempre se actualiza. */
  staleMs?: number;
}

/** `clave` null = todavía no pedir (falta un filtro, por ejemplo). La clave tiene que incluir todo lo que cambia el pedido. */
export function useQuery<T>(key: string | null, fn: Fetcher<T>, opts: UseQueryOptions = {}): QueryState<T> & { refetch: () => Promise<void> } {
  const { persist, staleMs = 0, tables, fallbackMs, refetchOnFocus } = opts;
  // Siempre el pedido más nuevo (con los valores del último render), aunque la clave no haya cambiado.
  const latest = useRef(fn);
  latest.current = fn;
  const run = useCallback((force: boolean) => (key
    ? fetchQuery(key, (signal) => latest.current(signal), { persist, force })
    : Promise.resolve()), [key, persist]);
  const refetch = useCallback(() => run(true), [run]);
  const snap = useSyncExternalStore(
    useCallback((cb: () => void) => (key ? subscribeQuery(key, cb) : () => undefined), [key]),
    () => (key ? entries.get(key)?.snap ?? EMPTY : EMPTY),
    () => EMPTY,
  ) as QueryState<T>;
  useEffect(() => {
    if (!key) return;
    const e = entry(key);
    if (persist && !e.snap.at) void loadFromDisk(key);
    if (e.snap.fromDisk || Date.now() - e.snap.at >= staleMs) void run(false);
  }, [key, persist, staleMs, run]);
  useEffect(() => {
    if (!key || !refetchOnFocus || typeof window === 'undefined') return;
    // Si ya hay un pedido en vuelo (varias pantallas miran la misma consulta), no se suma otro.
    const onFocus = () => { if (!entries.get(key)?.promise) void refetch(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [key, refetchOnFocus, refetch]);
  useLiveRefresh(tables ?? [], () => { void refetch(); }, fallbackMs);
  return { ...snap, refetch };
}
