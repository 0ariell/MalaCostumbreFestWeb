/**
 * Dónde guardan la puerta y la barra lo que hacen sin señal (F7.1): la lista de la puerta, los ingresos y las ventas por
 * subir. Antes iba todo a `localStorage` (tope de ~5 MB por sitio y cada escritura frena la pantalla); ahora va a
 * IndexedDB, que aguanta mucho más y escribe sin frenar.
 *
 *  - Lectura sincrónica: al abrir, se carga todo a memoria (`ready()`) y después se lee de ahí, como antes.
 *  - Escritura: queda en memoria en el acto y se graba en IndexedDB con durabilidad estricta. Lo que no puede perderse
 *    (una venta o un ingreso sin señal, la lista recién bajada) espera `flush()` y mira `failed(clave)` antes de
 *    confirmarlo en pantalla. Si IndexedDB no puede grabar (sin espacio), se intenta en `localStorage`; si tampoco,
 *    `problem()` lo avisa hasta que una grabación vuelva a andar.
 *  - Lo que el celular tenía en `localStorage` se pasa solo a IndexedDB y recién se borra de ahí cuando quedó grabado.
 *    Si la misma clave ya estaba en IndexedDB, no se pisa nada: queda como `leftover()` y la puerta y la barra lo
 *    fusionan sin duplicar (ventas por referencia, ingresos por entrada y hora).
 *  - Sin IndexedDB (navegador viejo, o si no abre en 3 s la primera vez): todo sigue en `localStorage` como antes. Si este
 *    celular ya guardaba en IndexedDB (marca `mc-staff-idb`) y ahora no abre, no se sigue a ciegas: `degraded()` y
 *    `problem()` lo avisan (la caja no deja cerrar, la puerta muestra el aviso) hasta recargar.
 *  - Varias pestañas: cada escritura se avisa a las otras (BroadcastChannel) para que lean lo mismo.
 */

const DB_NAME = 'mc-staff';
const STORE = 'kv';
const FIRST_OPEN_TIMEOUT = 3000;
const KNOWN_OPEN_TIMEOUT = 15000;
/** En localStorage: este celular ya guarda en IndexedDB (si después no abre, hay datos que no se ven). */
const MARK = 'mc-staff-idb';
/** En localStorage: un borrado que IndexedDB no pudo hacer; se repite al abrir. */
const TOMBSTONE = 'mc-staff-borrar:';
/** Claves que viven acá (con o sin `:fecha:persona` detrás). El resto sigue en localStorage. */
const PREFIXES = ['mc-door-v1', 'mc-bar-queue', 'mc-bar-review'];
export const isDurableKey = (key: string) => PREFIXES.some((p) => key === p || key.startsWith(`${p}:`));

const NO_SPACE = 'El celular no tiene espacio para guardar lo que se hace sin señal. Liberá espacio y no cierres esta pantalla.';
const NOT_OPEN = 'No se pudo abrir lo que este celular tenía guardado sin señal. Recargá la página; si sigue, avisale a un dueño.';

type Mode = 'local' | 'idb';
let mode: Mode = 'local';
let hydrated = false;
let degraded = false;
let readyPromise: Promise<void> | null = null;
let db: IDBDatabase | null = null;
const cache = new Map<string, string>();
const leftovers = new Map<string, string>();
/** Claves cuya última grabación no entró en IndexedDB y quedó en localStorage. */
const fellBack = new Set<string>();
/** Claves cuya última grabación no entró en ningún lado (solo están en memoria). */
const failedKeys = new Set<string>();
let pending = 0;
let waiters: (() => void)[] = [];
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

const hasIdb = () => typeof indexedDB !== 'undefined' && indexedDB !== null;
const notify = () => listeners.forEach((fn) => fn());
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const lsRemove = (k: string) => { try { localStorage.removeItem(k); return true; } catch { return false; } };
function settle() { pending -= 1; if (pending === 0) { const w = waiters; waiters = []; w.forEach((fn) => fn()); } }

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

function open(timeout: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => { late = true; reject(new Error('IndexedDB no abrió a tiempo')); }, timeout);
    let r: IDBOpenDBRequest;
    try { r = indexedDB.open(DB_NAME, 1); } catch (e) { clearTimeout(timer); reject(e); return; }
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    // Si abre después del límite, ya se siguió sin ella: se cierra para no trabar una actualización futura.
    r.onsuccess = () => { if (late) { r.result.close(); return; } clearTimeout(timer); resolve(r.result); };
    r.onerror = () => { clearTimeout(timer); reject(r.error); };
  });
}

function localKeys(prefix?: string): string[] {
  try {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (prefix ? k.startsWith(prefix) : isDurableKey(k))) out.push(k);
    }
    return out;
  } catch { return []; }
}

/** Graba una clave (o la borra, con null) en IndexedDB; si falla, cae a localStorage. */
function persist(key: string, value: string | null) {
  if (!db) return;
  pending += 1;
  let done = false;
  const ok = () => {
    if (done) return; done = true;
    failedKeys.delete(key);
    // Lo que había quedado en localStorage por una falla anterior ya es viejo: se saca para que no vuelva a fusionarse.
    if (fellBack.delete(key)) lsRemove(key);
    if (value === null) lsRemove(TOMBSTONE + key);
    notify(); settle();
  };
  const fallback = () => {
    if (done) return; done = true;
    // Un borrado que no entró se anota para repetirlo al abrir (si no, la cola vieja volvería).
    const saved = value === null ? (lsRemove(key) && lsSet(TOMBSTONE + key, '1')) : lsSet(key, value);
    if (saved) { failedKeys.delete(key); if (value !== null) fellBack.add(key); }
    else failedKeys.add(key);
    notify(); settle();
  };
  try {
    const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
    const store = tx.objectStore(STORE);
    if (value === null) store.delete(key); else store.put(value, key);
    tx.oncomplete = ok;
    tx.onerror = fallback;
    tx.onabort = fallback;
  } catch { fallback(); }
}

function listen() {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    channel = new BroadcastChannel(DB_NAME);
    channel.onmessage = (e: MessageEvent<{ key: string; value: string | null }>) => {
      const { key, value } = e.data ?? {};
      if (typeof key !== 'string' || !isDurableKey(key)) return;
      if (typeof value === 'string') cache.set(key, value); else cache.delete(key);
      notify();
    };
  } catch { channel = null; }
}
const tell = (key: string, value: string | null) => { try { channel?.postMessage({ key, value }); } catch { /* otra pestaña lo verá al recargar */ } };

async function hydrate(): Promise<void> {
  if (!hasIdb()) { hydrated = true; return; }
  const known = lsGet(MARK) === '1';
  try {
    db = await open(known ? KNOWN_OPEN_TIMEOUT : FIRST_OPEN_TIMEOUT);
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const [keys, values] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
    keys.forEach((k, i) => { if (typeof k === 'string' && typeof values[i] === 'string') cache.set(k, values[i] as string); });
    mode = 'idb';
    lsSet(MARK, '1');
    // Borrados que habían quedado pendientes.
    for (const t of localKeys(TOMBSTONE)) { const k = t.slice(TOMBSTONE.length); cache.delete(k); persist(k, null); }
    const moved: string[] = [];
    for (const k of localKeys()) {
      const v = lsGet(k);
      if (v === null) continue;
      if (cache.has(k)) { leftovers.set(k, v); continue; }
      cache.set(k, v); moved.push(k); persist(k, v);
    }
    hydrated = true;
    listen();
    if (moved.length) {
      await flush();
      // Solo se borra de localStorage lo que quedó grabado en IndexedDB (si cayó a localStorage, sigue ahí y está bien).
      for (const k of moved) if (!fellBack.has(k) && !failedKeys.has(k)) lsRemove(k);
    }
  } catch {
    db = null; mode = 'local'; cache.clear(); hydrated = true;
    if (known) { degraded = true; notify(); }
  }
}

export const durable = {
  /** Carga lo guardado a memoria. Hay que esperarla antes de la primera lectura (puerta y barra lo hacen solas). */
  ready(): Promise<void> { if (!readyPromise) readyPromise = hydrate(); return readyPromise; },
  /** ¿Ya se puede leer? Sin IndexedDB, siempre (se lee directo de localStorage). */
  isReady: () => hydrated || !hasIdb(),
  mode: () => mode,
  /** Este celular tenía cosas en IndexedDB y ahora no abre: lo guardado no se ve hasta recargar. */
  degraded: () => degraded,
  get(key: string): string | null {
    if (mode === 'local') return localStorage.getItem(key);
    return cache.get(key) ?? null;
  },
  /** Igual que localStorage.setItem: en modo local tira error si no hay espacio. Con IndexedDB, mirar `failed()` tras `flush()`. */
  set(key: string, value: string): void {
    if (mode === 'local') { localStorage.setItem(key, value); return; }
    cache.set(key, value); persist(key, value); tell(key, value);
  },
  remove(key: string): void {
    if (mode === 'local') { localStorage.removeItem(key); return; }
    cache.delete(key); persist(key, null); tell(key, null);
  },
  /** ¿La última grabación de esta clave no entró en ningún lado? (solo está en memoria) */
  failed: (key: string) => failedKeys.has(key),
  /** Lo que quedó en localStorage para una clave que ya estaba en IndexedDB: hay que fusionarlo y después `dropLeftover`. */
  leftover: (key: string) => leftovers.get(key) ?? null,
  dropLeftover(key: string) {
    if (!leftovers.delete(key)) return;
    void flush().then(() => { if (!fellBack.has(key) && !failedKeys.has(key)) lsRemove(key); });
  },
  /** Espera a que todo lo escrito quede grabado (o haya fallado). */
  flush(): Promise<void> { return pending === 0 ? Promise.resolve() : new Promise((resolve) => { waiters.push(resolve); }); },
  /** Vacío si todo se está guardando bien. */
  problem: () => (degraded ? NOT_OPEN : failedKeys.size ? NO_SPACE : ''),
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

function flush() { return durable.flush(); }
