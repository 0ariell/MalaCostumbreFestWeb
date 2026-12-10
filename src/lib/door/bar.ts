/**
 * Barra (plan 14 · N4): registrar lo que se vendió para tener la plata contabilizada.
 *  - Venta común: productos → Efectivo o Transferencia. Sin QR.
 *  - Con QR (consumición incluida o beneficios): se escanea, se ve el saldo y los beneficios, y se
 *    descuenta; lo que falte se paga en efectivo o transferencia.
 *  - Sin señal: las ventas comunes quedan en una cola en el celular (con su hora real) y se suben solas.
 *    Cada venta lleva una referencia única: reintentar nunca registra dos veces.
 *  - Cada barman cobra desde SU caja: la abre con el fondo que le dieron y la cierra contando la plata a ciegas
 *    (el servidor calcula lo esperado). Deshacer una venta pide motivo; pasados 5 minutos lo resuelve el encargado.
 */
import { invalidate } from '@/lib/data/query';
import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth, authStore } from '@/lib/data/auth';
import { remoteStore } from '@/lib/data/supabase/store';
import { money } from '@/lib/domain/money';
import { parseStock, parseStockLeft, type StockKind, type StockLeft, type StockRow } from '@/lib/domain/barControl';
import { fail, ok, type Result } from '@/lib/domain/types';
import { durable } from './durable';

export interface BarPerk { linkId: string; kind: 'producto' | 'descuento'; title: string; productId: string | null; productName: string | null; quantity: number; pct: number | null; amount: number | null; category: string | null }
export interface BarClient { ticketId: string; name: string; type: string; seatRole: string | null; walletId: string | null; balance: number | null; initial: number | null; perks: BarPerk[]; dni?: string; fijo: boolean }
interface BarResult { saleId: string; total: number; discount: number; fromWallet: number; extra: number; balance: number | null; repeated: boolean; queued?: boolean }
export type BarMethod = 'efectivo' | 'qr_mp';
interface Queued { ref: string; items: { product_id: string; quantity: number }[]; total?: number; method: BarMethod; station: string; at: string; attempts?: number; nextTryAt?: number; lastError?: string; uploadStarted?: boolean; undoRequested?: boolean; undoReason?: string }

/** La caja del barman. `id` es null mientras todavía no se pudo avisar al servidor (se abrió sin señal). */
export interface BarShift { id: string | null; ref: string; station: string; float: number; openedAt: string }
export interface BarWithdrawal { amount: number; at: string; by: string; note: string | null }
export interface BarRequestMine { id: string; ref: string; status: 'pendiente' | 'aprobada' | 'rechazada'; reason: string; note: string | null; total: number; requestedAt: string }
export interface BarMe { lead: boolean; sales: number; withdrawals: BarWithdrawal[]; requests: BarRequestMine[]; toResolve: number }
export interface BarSaleRow {
  ref: string; at: string; total: number; cash: number; digital: number; wallet: number; discount: number;
  voidedAt: string | null; reason: string | null; items: { name: string; quantity: number }[]; request: { status: string; note: string | null } | null;
  /** Todavía está en el celular, sin subir. */
  pending: boolean;
}
export interface BoardShift { id: string; userId: string; name: string; station: string; openedAt: string; float: number; sales: number; cash: number; digital: number; voids: number; withdrawn: number; expected: number }
export interface BoardRequest { id: string; reason: string; requestedAt: string; who: string; station: string | null; own: boolean; saleAt: string; total: number; method: string | null; items: { name: string; quantity: number }[] }
export interface Board { shifts: BoardShift[]; requests: BoardRequest[] }
/** Minutos que tiene quien cobró para deshacer su propia venta sin pedir permiso (los mismos que usa el servidor). */
export const UNDO_MINUTES = 5;

const QUEUE_KEY = 'mc-bar-queue';
const MIGRATION_KEY = `${QUEUE_KEY}:migration`;
const shiftKey = (userId: string) => `mc-bar-shift:${activeEventId}:${userId}`;
const meKey = (userId: string) => `mc-bar-me:${activeEventId}:${userId}`;
const REASONS: Record<string, string> = {
  formato: 'Eso no es un QR de Mala Costumbre.',
  no_existe: 'La entrada no existe.',
  firma_invalida: 'QR falso o adulterado.',
  vencido: 'QR vencido (captura). Pedile que abra "Mis entradas".',
  anulada: 'Entrada anulada: no tiene saldo.',
  otra_fiesta: 'QR de otra fecha: el saldo vale solo en la fiesta en la que se compró.',
  qr_viejo: 'QR viejo: esta fecha acepta solo el QR nuevo. Pedile que abra "Mis entradas".',
};

let boundUserId: string | null = null;
let boundQueueKey: string | null = null;
const queueKey = (userId: string) => `${QUEUE_KEY}:${activeEventId}:${userId}`;

async function rpc(fn: string, body: unknown, timeout = 10000, expectedUserId = boundUserId) {
  if (!expectedUserId || authStore.snapshot()?.id !== expectedUserId) throw Object.assign(new Error('Tu sesión venció. Volvé a ingresar.'), { kind: 'auth' });
  const token = await auth.accessToken();
  if (authStore.snapshot()?.id !== expectedUserId) throw Object.assign(new Error('Tu sesión venció. Volvé a ingresar.'), { kind: 'auth' });
  // Sesión local vigente pero sin poder renovar el token (típico sin señal real): se trata como falta de red.
  if (!token) throw Object.assign(new Error('No se pudo renovar la sesión'), { kind: 'token' });
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  const data = await res.json().catch(() => null);
  // `code`: código estable de la base (docs/errores.md), para decidir sin leer el texto.
  if (!res.ok) throw Object.assign(new Error(String(data?.message || 'No se pudo completar.').replace(/^Sin permiso$/, 'Tu usuario no tiene permiso de barra.')), { kind: 'server', code: typeof data?.code === 'string' ? data.code : undefined });
  return data;
}
/** Quién está logueado ahora (para lo que se hace desde el panel, sin una barra "abierta" atada a la cuenta). */
const currentUser = () => boundUserId ?? authStore.snapshot()?.id ?? null;
const isNetwork = (e: unknown) => e instanceof TypeError || (e as { kind?: string })?.kind === 'token' || (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError';

function readQueue(key = boundQueueKey): Queued[] {
  if (!key) return [];
  try { const value = JSON.parse(durable.get(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
}
function writeQueue(q: Queued[], key = boundQueueKey, notify = true): boolean {
  if (!key) return false;
  try { durable.set(key, JSON.stringify(q)); }
  catch { listeners.forEach((fn) => fn()); return false; }
  if (notify && key === boundQueueKey) listeners.forEach((fn) => fn());
  return true;
}
function migrateLegacy(targetKey: string) {
  try {
    const legacyRaw = durable.get(QUEUE_KEY);
    if (!legacyRaw) return;
    const legacy = JSON.parse(legacyRaw) as Queued[];
    if (!Array.isArray(legacy)) return;
    const claimedBy = durable.get(MIGRATION_KEY);
    if (claimedBy && claimedBy !== targetKey) return;
    if (!claimedBy) durable.set(MIGRATION_KEY, targetKey);
    const targetRaw = durable.get(targetKey);
    const target = targetRaw ? JSON.parse(targetRaw) as Queued[] : [];
    if (!Array.isArray(target)) return;
    const merged = [...target];
    const refs = new Set(target.map((item) => item.ref));
    for (const item of legacy) if (!refs.has(item.ref)) { refs.add(item.ref); merged.push(item); }
    durable.set(targetKey, JSON.stringify(merged));
    try { durable.remove(QUEUE_KEY); }
    catch { /* se vuelve a fusionar por referencia al próximo inicio */ }
  } catch { /* se reintenta al volver a vincular la cuenta */ }
}
/** Ventas que quedaron en localStorage con la clave ya en IndexedDB: se suman sin repetir (cada venta tiene su referencia). */
function mergeLeftover(targetKey: string) {
  try {
    const left = JSON.parse(durable.leftover(targetKey) || 'null') as Queued[] | null;
    if (!Array.isArray(left)) return;
    const current = readQueue(targetKey);
    const refs = new Set(current.map((item) => item.ref));
    const merged = [...current, ...left.filter((item) => item && typeof item.ref === 'string' && !refs.has(item.ref))];
    if (writeQueue(merged, targetKey, false)) durable.dropLeftover(targetKey);
  } catch { /* se reintenta al volver a vincular la cuenta */ }
}
const listeners = new Set<() => void>();
let syncing = false;
let pendingBind: string | null | undefined;
/** Se cumple cuando la cuenta pedida ya quedó vinculada: cobrar, subir y consultar la caja esperan esto. */
let bound: Promise<void> = Promise.resolve();
durable.subscribe(() => listeners.forEach((fn) => fn()));
if (typeof window !== 'undefined') void durable.ready();
type UploadOutcome = { started: boolean; uploaded: boolean; storageOk: boolean; stop: boolean };
const uploads = new Map<string, Promise<UploadOutcome>>();

/**
 * Un "deshacer" que el servidor rechaza (por ejemplo, pasaron más de 5 minutos y solo un dueño puede anular) no se puede cumplir
 * reintentando: se saca de la cola para que no frene al resto ni bloquee el cierre de caja, y queda anotado para avisar.
 */
export interface ReviewItem { ref: string; message: string; at: number }
const reviewKey = () => (boundUserId ? `mc-bar-review:${activeEventId}:${boundUserId}` : null);
function readReview(): ReviewItem[] {
  const key = reviewKey();
  if (!key) return [];
  try { const v = JSON.parse(durable.get(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeReview(items: ReviewItem[]) {
  const key = reviewKey();
  if (!key) return;
  try { durable.set(key, JSON.stringify(items)); } catch { /* sin almacenamiento */ }
  listeners.forEach((fn) => fn());
}

/** Como writeQueue, pero espera a que quede grabado (con IndexedDB la grabación termina un instante después). */
async function saveQueue(q: Queued[], key = boundQueueKey): Promise<boolean> {
  if (!writeQueue(q, key)) return false;
  await durable.flush();
  return !key || !durable.failed(key);
}
function removeQueued(ref: string, key = boundQueueKey): Promise<boolean> {
  return saveQueue(readQueue(key).filter((x) => x.ref !== ref), key);
}

function upload(q: Queued, key: string, userId: string): Promise<UploadOutcome> {
  const uploadKey = `${key}:${q.ref}`;
  const running = uploads.get(uploadKey);
  if (running) return running;

  // El microtask permite publicar la operación en `uploads` antes del primer await.
  // Así un "deshacer" simultáneo siempre puede esperarla y decidir con su resultado.
  const job = Promise.resolve().then(async (): Promise<UploadOutcome> => {
    if (boundUserId !== userId || boundQueueKey !== key) return { started: false, uploaded: false, storageOk: true, stop: true };
    // Se persiste antes del pedido: si se pierde la respuesta o la app se recarga, no podemos
    // asegurar que la venta no llegó y "deshacer" deberá consultar al servidor.
    const marked = await saveQueue(readQueue(key).map((x) => x.ref === q.ref ? { ...x, uploadStarted: true } : x), key);
    if (!marked) return { started: false, uploaded: false, storageOk: false, stop: true };
    try {
      await rpc('bar_charge_v2', { p_event: activeEventId, p_wallet: null, p_items: q.items, p_method: q.method, p_station: q.station, p_ref: q.ref, p_perk: null, p_at: q.at }, 10000, userId);
      // Una venta que el barman ya deshizo sin señal se carga igual (así queda el registro) y se anula enseguida con su motivo.
      const storageOk = q.undoRequested ? true : await removeQueued(q.ref, key);
      return { started: true, uploaded: true, storageOk, stop: !storageOk };
    } catch (e) {
      if (isNetwork(e)) return { started: true, uploaded: false, storageOk: true, stop: true };
      // Un producto que ya no está en la carta (lo borraron mientras esta venta esperaba señal) no se arregla reintentando:
      // se saca de la cola para que no frene al resto ni bloquee el cierre de caja, y queda anotada para que un dueño la cargue.
      // MC301 (docs/errores.md); el texto queda de respaldo para respuestas viejas.
      if ((e as { kind?: string }).kind === 'server' && ((e as { code?: string }).code === 'MC301' || /no est[aá] en la carta/i.test((e as Error).message))) {
        const removed = await removeQueued(q.ref, key);
        if (removed) writeReview([...readReview(), { ref: q.ref, message: `Una venta${q.total ? ` de ${money(q.total)}` : ''} no se pudo cargar: un producto ya no está en la carta.`, at: Date.now() }]);
        return { started: true, uploaded: false, storageOk: removed, stop: !removed };
      }
      const attempts = (q.attempts ?? 0) + 1;
      const delay = Math.min(5 * 60_000, 5_000 * 2 ** Math.min(attempts - 1, 6));
      const storageOk = await saveQueue(readQueue(key).map((x) => x.ref === q.ref ? { ...x, attempts, nextTryAt: Date.now() + delay, lastError: (e as Error).message } : x), key);
      return { started: true, uploaded: false, storageOk, stop: !storageOk || (e as { kind?: string }).kind === 'auth' };
    }
  });
  uploads.set(uploadKey, job);
  void job.finally(() => { if (uploads.get(uploadKey) === job) uploads.delete(uploadKey); });
  return job;
}

function readShift(): BarShift | null {
  if (!boundUserId) return null;
  try { const v = JSON.parse(localStorage.getItem(shiftKey(boundUserId)) || 'null'); return v && typeof v.ref === 'string' ? v as BarShift : null; } catch { return null; }
}
function writeShift(shift: BarShift | null) {
  if (!boundUserId) return;
  try { if (shift) localStorage.setItem(shiftKey(boundUserId), JSON.stringify(shift)); else localStorage.removeItem(shiftKey(boundUserId)); } catch { /* sin almacenamiento: queda en memoria del servidor */ }
  listeners.forEach((fn) => fn());
}
let meCache: { userId: string; value: BarMe } | null = null;
function readMe(): BarMe | null {
  if (!boundUserId) return null;
  if (meCache?.userId === boundUserId) return meCache.value;
  try { const v = JSON.parse(localStorage.getItem(meKey(boundUserId)) || 'null'); if (v && typeof v === 'object') { meCache = { userId: boundUserId, value: v as BarMe }; return v as BarMe; } } catch { /* sin datos guardados */ }
  return null;
}
function writeMe(value: BarMe | null) {
  if (!boundUserId) return;
  meCache = value ? { userId: boundUserId, value } : null;
  try { if (value) localStorage.setItem(meKey(boundUserId), JSON.stringify(value)); else localStorage.removeItem(meKey(boundUserId)); } catch { /* sin almacenamiento */ }
  listeners.forEach((fn) => fn());
}
const toItems = (list: any[] | null | undefined) => (list ?? []).map((i) => ({ name: String(i.nombre ?? 'Producto'), quantity: Number(i.cantidad) || 0 }));
const toShift = (r: any, ref?: string): BarShift => ({ id: r.id, ref: ref ?? r.id, station: r.station, float: r.opening_float, openedAt: r.opened_at });

/** Le avisa al servidor que la caja se abrió (idempotente: la misma referencia nunca abre dos). */
async function openOnServer(shift: BarShift): Promise<'ok' | 'offline' | 'error'> {
  try {
    const r = await rpc('bar_shift_open', { p_event: activeEventId, p_station: shift.station, p_float: shift.float, p_ref: shift.ref, p_at: shift.openedAt });
    writeShift(toShift(r, shift.ref));
    return 'ok';
  } catch (e) {
    if (isNetwork(e)) return 'offline';
    if ((e as { kind?: string }).kind === 'auth') return 'offline';
    // El servidor no aceptó abrir esta caja (permiso, monto): no se arregla reintentando.
    writeShift(null);
    writeReview([...readReview(), { ref: shift.ref, message: `No se pudo abrir la caja: ${(e as Error).message}`, at: Date.now() }]);
    return 'error';
  }
}

async function openShiftNow(): Promise<'ok' | 'offline' | 'error' | 'none'> {
  const shift = readShift();
  if (!shift) return 'none';
  if (shift.id) return 'ok';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  return openOnServer(shift);
}

function toResult(r: Record<string, any>): BarResult {
  return { saleId: r.sale_id, total: r.total, discount: r.discount ?? 0, fromWallet: r.from_wallet, extra: r.extra, balance: r.balance ?? null, repeated: !!r.repetido };
}

export const bar = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  pending: () => readQueue().length,
  /** Deshacer que no se pudo cumplir solo: hay que avisarle a un dueño para que la anule desde el panel. */
  reviewCount: () => readReview().length,
  reviewItems: () => readReview(),
  clearReview() { writeReview([]); },
  /** Vacío si el celular está guardando bien lo que se vende sin señal. */
  storageProblem: () => durable.problem(),
  bindUser(userId: string | null) {
    // Antes de tener lo guardado no se lee ni se escribe la cola: se vincula apenas esté (la última cuenta pedida gana).
    if (!durable.isReady()) {
      const first = pendingBind === undefined;
      pendingBind = userId;
      if (first) bound = durable.ready().then(() => { const next = pendingBind ?? null; pendingBind = undefined; bar.bindUser(next); });
      return;
    }
    meCache = null;
    if (!userId) {
      boundUserId = null;
      boundQueueKey = null;
    } else {
      const nextKey = queueKey(userId);
      migrateLegacy(nextKey);
      mergeLeftover(nextKey);
      boundUserId = userId;
      boundQueueKey = nextKey;
    }
    listeners.forEach((fn) => fn());
  },

  async lookup(raw: string): Promise<Result<BarClient>> {
    await bound;
    try {
      const r = await rpc('bar_lookup_v2', { p_token: raw });
      if (!r?.ok) return fail(REASONS[r?.reason] ?? 'No se pudo leer el QR.');
      return ok({
        ticketId: r.ticket_id, name: r.name, dni: r.dni ?? undefined, fijo: raw.startsWith('MC2.') || raw.split('.')[2] === 'S', type: r.type, seatRole: r.seat_role, walletId: r.wallet_id, balance: r.balance, initial: r.initial,
        perks: (r.perks ?? []).map((p: any) => ({ linkId: p.link_id, kind: p.kind, title: p.title, productId: p.product_id, productName: p.product_name, quantity: p.quantity, pct: p.pct, amount: p.amount, category: p.category })),
      });
    } catch (e) {
      return fail(isNetwork(e) ? 'Sin señal: no se puede ver el saldo. Cobrá todo aparte.' : (e as Error).message);
    }
  },

  /** Registra la venta. Sin señal y sin QR: queda en cola y se sube sola (no se pierde ni se duplica). */
  async charge(input: { walletId: string | null; total?: number; items: { productId: string; quantity: number }[]; method: BarMethod; station: string; ref: string; perkId?: string | null }): Promise<Result<BarResult>> {
    await bound;
    const items = input.items.map((i) => ({ product_id: i.productId, quantity: i.quantity }));
    const at = new Date().toISOString();
    if (!readShift()) return fail('Abrí tu caja antes de cobrar.');
    // Si la caja se abrió sin señal, primero se le avisa al servidor (si no hay señal, la venta común espera en la cola).
    if (readShift()?.id === null) await openShiftNow();
    const usesQr = !!input.walletId || !!input.perkId;
    if (!usesQr && typeof navigator !== 'undefined' && navigator.onLine === false) return this.enqueueSaved({ ref: input.ref, items, total: input.total, method: input.method, station: input.station, at });
    try {
      const r = await rpc('bar_charge_v2', {
        p_event: activeEventId, p_wallet: input.walletId, p_items: items, p_method: input.method, p_station: input.station,
        p_ref: input.ref, p_perk: input.perkId ?? null, p_at: at,
      });
      void remoteStore.sync();
      return ok(toResult(r));
    } catch (e) {
      if (isNetwork(e) && !usesQr) return this.enqueueSaved({ ref: input.ref, items, total: input.total, method: input.method, station: input.station, at });
      return fail(isNetwork(e) ? 'Sin señal: no se pudo usar el saldo. Probá de nuevo (no se cobra dos veces) o cobrá todo aparte.' : (e as Error).message);
    }
  },

  /** Como enqueue, pero solo confirma la venta cuando quedó grabada en el celular (con IndexedDB, un instante después). */
  async enqueueSaved(q: Queued): Promise<Result<BarResult>> {
    const r = this.enqueue(q);
    const key = boundQueueKey;
    if (!r.ok || r.value.repeated || !key) return r;
    await durable.flush();
    if (!durable.failed(key)) return r;
    writeQueue(readQueue(key).filter((x) => x.ref !== q.ref), key);
    return fail('El celular no pudo guardar la venta. Liberá espacio del navegador y volvé a cobrarla.');
  },
  enqueue(q: Queued): Result<BarResult> {
    if (!boundUserId || !boundQueueKey) return fail('Tu sesión todavía no está lista. Volvé a intentar.');
    const current = readQueue();
    if (current.some((x) => x.ref === q.ref)) return ok({ saleId: q.ref, total: 0, discount: 0, fromWallet: 0, extra: 0, balance: null, repeated: true, queued: true });
    if (!writeQueue([...current, q])) return fail('El celular no pudo guardar la venta. Liberá espacio del navegador y volvé a cobrarla.');
    return ok({ saleId: q.ref, total: 0, discount: 0, fromWallet: 0, extra: 0, balance: null, repeated: false, queued: true });
  },

  /** Sube las ventas hechas sin señal. Devuelve cuántas subió. */
  async sync(): Promise<number> {
    await bound;
    if (!boundUserId || !boundQueueKey) return 0;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    if (syncing) return 0;   // una subida a la vez
    syncing = true;
    try { return await this.syncNow(); } finally { syncing = false; }
  },
  async syncNow(): Promise<number> {
    await bound;
    const expectedUserId = boundUserId;
    const expectedQueueKey = boundQueueKey;
    if (!expectedUserId || !expectedQueueKey || authStore.snapshot()?.id !== expectedUserId) return 0;
    let n = 0;
    // Primero la caja (si se abrió sin señal): las ventas no se aceptan sin una caja abierta.
    const shiftState = await openShiftNow();
    if (shiftState === 'offline') return 0;
    for (const q of readQueue(expectedQueueKey)) {
      if (boundUserId !== expectedUserId || boundQueueKey !== expectedQueueKey) break;
      // La cola pudo cambiar mientras se subía una venta anterior. Una venta que el
      // operador ya deshizo no debe revivir desde esta copia vieja del recorrido.
      const current = readQueue(expectedQueueKey).find((candidate) => candidate.ref === q.ref);
      if (!current) continue;
      if (current.undoRequested) {
        // Una venta deshecha sin señal que nunca llegó al servidor se carga primero, para que quede el registro, y se anula enseguida.
        if (!current.uploadStarted) {
          const sent = await upload(current, expectedQueueKey, expectedUserId);
          if (!sent.uploaded) { if (sent.stop) break; continue; }
        }
        try {
          await rpc('bar_void_v2', { p_ref: current.ref, p_reason: current.undoReason || 'Deshecha sin señal' }, 10000, expectedUserId);
          if (!(await removeQueued(current.ref, expectedQueueKey))) break;
          void remoteStore.sync();
        } catch (e) {
          // Sin señal o sin permiso: se corta y se reintenta después. Un rechazo del servidor no se arregla esperando.
          if (isNetwork(e) || (e as { kind?: string }).kind !== 'server') break;
          if (!(await removeQueued(current.ref, expectedQueueKey))) break;
          writeReview([...readReview(), { ref: current.ref, message: (e as Error).message, at: Date.now() }]);
        }
        continue;
      }
      if ((current.nextTryAt ?? 0) > Date.now()) continue;
      const outcome = await upload(current, expectedQueueKey, expectedUserId);
      if (outcome.uploaded && outcome.storageOk) n++;
      if (outcome.stop) break;
    }
    if (n) void remoteStore.sync();
    return n;
  },

  /**
   * Deshacer una venta, siempre con motivo. Dentro de los 5 minutos se deshace al instante; pasado ese tiempo el servidor
   * genera un pedido para el encargado ('pedido'). Si todavía estaba en cola, queda anotada para anularse al subirse.
   */
  async undo(ref: string, reason: string): Promise<Result<{ status: 'anulada' | 'pedido' }>> {
    await bound;
    const why = reason.trim();
    if (why.length < 3) return fail('Escribí el motivo.');
    const currentQueueKey = boundQueueKey;
    const currentUserId = boundUserId;
    if (!currentQueueKey || !currentUserId) return fail('Tu sesión todavía no está lista. Volvé a intentar.');
    const inFlight = uploads.get(`${currentQueueKey}:${ref}`);
    const outcome = inFlight ? await inFlight : null;
    const queued = readQueue().find((x) => x.ref === ref);
    const mayHaveReachedServer = !!outcome?.started || !!queued?.uploadStarted;

    // La intención y el motivo quedan guardados antes de hablar con el servidor: si se corta la conexión o se recarga la app,
    // la sincronización reintentará la anulación y jamás volverá a cobrar esta referencia.
    if (queued && (!queued.undoRequested || queued.undoReason !== why)) {
      const marked = await saveQueue(readQueue().map((x) => x.ref === ref ? { ...x, undoRequested: true, undoReason: why } : x));
      if (!marked) return fail('El celular no pudo preparar el deshacer. Liberá espacio del navegador y volvé a intentarlo.');
    }
    // Sin subida en curso ni confirmación del servidor, la anulación se hace cuando la venta se suba.
    if (queued && !mayHaveReachedServer) return ok({ status: 'anulada' });

    try {
      const r = await rpc('bar_void_v2', { p_ref: ref, p_reason: why }, 10000, currentUserId);
      if (readQueue().some((x) => x.ref === ref) && !(await removeQueued(ref))) {
        return fail('La venta se deshizo, pero el celular no pudo limpiar el pendiente. Liberá espacio y volvé a intentarlo.');
      }
      void remoteStore.sync();
      return ok({ status: r?.estado === 'pedido' ? 'pedido' : 'anulada' });
    }
    catch (e) { return fail(isNetwork(e) ? 'Sin señal: probá de nuevo en un rato.' : (e as Error).message); }
  },

  /** La caja de este celular (null si no hay una abierta). */
  shift: () => readShift(),
  /** Lo último que se supo del servidor sobre este barman: si es encargado, retiros y pedidos. */
  me: () => readMe(),

  /** Abre la caja con el fondo que le dieron. Sin señal queda abierta en el celular y se avisa sola al volver. */
  async openShift(station: string, float: number): Promise<Result<BarShift>> {
    await bound;
    if (!boundUserId) return fail('Tu sesión todavía no está lista. Volvé a intentar.');
    const name = station.trim();
    if (!name || name.length > 40) return fail('Ponele un nombre a la barra (hasta 40 letras).');
    if (!Number.isInteger(float) || float < 0 || float > 5_000_000) return fail('Revisá la plata con la que abrís la caja.');
    const existing = readShift();
    if (existing) return ok(existing);
    const shift: BarShift = { id: null, ref: crypto.randomUUID(), station: name, float, openedAt: new Date().toISOString() };
    writeShift(shift);
    const state = await openShiftNow();
    if (state === 'error') return fail(readReview().at(-1)?.message ?? 'No se pudo abrir la caja.');
    return ok(readShift() ?? shift);
  },

  /** Trae del servidor la caja, los retiros y los pedidos. Si el servidor ya tiene una caja abierta de este usuario, esa es la suya. */
  async refreshMe(): Promise<Result<BarMe>> {
    await bound;
    const userId = boundUserId;
    if (!userId) return fail('Tu sesión todavía no está lista. Volvé a intentar.');
    try {
      const r = await rpc('bar_me', { p_event: activeEventId }, 10000, userId);
      if (boundUserId !== userId) return fail('Tu sesión cambió.');
      const local = readShift();
      if (r.caja) { if (local?.id !== r.caja.id) writeShift(toShift(r.caja, local?.ref)); }
      else if (local?.id) writeShift(null);   // la cerró el encargado o un dueño
      const me: BarMe = {
        lead: !!r.encargado, sales: Number(r.caja?.ventas ?? 0), toResolve: Number(r.por_resolver ?? 0),
        withdrawals: (r.caja?.retiros ?? []).map((w: any) => ({ amount: w.monto, at: w.hora, by: w.por ?? '—', note: w.nota ?? null })),
        requests: (r.pedidos ?? []).map((q: any) => ({ id: q.id, ref: q.ref, status: q.estado, reason: q.motivo, note: q.nota ?? null, total: q.total, requestedAt: q.pedido_a })),
      };
      writeMe(me);
      return ok(me);
    } catch (e) { return fail(isNetwork(e) ? 'Sin señal.' : (e as Error).message); }
  },

  /** Las ventas de la caja abierta, con las que todavía están en el celular sin subir. Sin totales acumulados: el cierre es a ciegas. */
  async mySales(nameOf: (productId: string) => string): Promise<Result<BarSaleRow[]>> {
    await bound;
    const queued = readQueue().map((q): BarSaleRow => ({
      ref: q.ref, at: q.at, total: q.total ?? 0, cash: q.method === 'efectivo' ? q.total ?? 0 : 0, digital: q.method === 'qr_mp' ? q.total ?? 0 : 0, wallet: 0, discount: 0,
      voidedAt: q.undoRequested ? new Date().toISOString() : null, reason: q.undoReason ?? null, request: null, pending: true,
      items: q.items.map((i) => ({ name: nameOf(i.product_id), quantity: i.quantity })),
    }));
    try {
      const r = await rpc('bar_my_sales', { p_event: activeEventId });
      const server: BarSaleRow[] = (r ?? []).map((x: any) => ({
        ref: x.ref, at: x.hora, total: x.total, cash: x.efectivo, digital: x.transferencia, wallet: x.saldo, discount: x.beneficio,
        voidedAt: x.anulada ?? null, reason: x.motivo ?? null, items: toItems(x.productos), request: x.pedido ? { status: x.pedido.estado, note: x.pedido.nota ?? null } : null, pending: false,
      }));
      const known = new Set(server.map((x) => x.ref));
      return ok([...queued.filter((q) => !known.has(q.ref)), ...server].sort((a, b) => b.at.localeCompare(a.at)));
    } catch (e) {
      if (isNetwork(e)) return ok(queued.sort((a, b) => b.at.localeCompare(a.at)));
      return fail((e as Error).message);
    }
  },

  /** Cierre de caja a ciegas: se cuenta la plata y el servidor compara con lo que debería haber. */
  async close(counted: number, note?: string): Promise<Result<{ expected: number; counted: number; difference: number }>> {
    await bound;
    // Si lo guardado en el celular no se pudo abrir, puede haber ventas sin subir que no se ven: no se cierra a ciegas.
    if (durable.degraded()) return fail('No se pudo abrir lo que este celular tenía guardado. Recargá la página antes de cerrar la caja.');
    if (readQueue().length) return fail('Todavía hay ventas por subir. Conectá el celular y esperá a que se suban antes de cerrar la caja.');
    if (!readShift()) return fail('No tenés una caja abierta.');
    if ((await openShiftNow()) !== 'ok') return fail('El cierre necesita señal. Conectá el celular y volvé a intentar.');
    try {
      const r = await rpc('bar_shift_close', { p_event: activeEventId, p_counted: counted, p_note: note?.trim() || null });
      writeShift(null);
      writeMe(null);
      return ok({ expected: r.esperado, counted: r.contado, difference: r.diferencia });
    } catch (e) { return fail(isNetwork(e) ? 'Sin señal: el cierre necesita señal.' : (e as Error).message); }
  },

  /** Encargado o dueño: cajas abiertas (con lo que deberían tener) y pedidos por resolver. */
  async board(): Promise<Result<Board>> {
    await bound;
    try {
      const r = await rpc('bar_board', { p_event: activeEventId }, 10000, currentUser());
      return ok({
        shifts: (r.cajas ?? []).map((c: any): BoardShift => ({ id: c.id, userId: c.user_id, name: c.nombre, station: c.barra, openedAt: c.abierta_a, float: c.fondo, sales: c.ventas, cash: c.efectivo, digital: c.transferencia, voids: c.anuladas, withdrawn: c.retiros, expected: c.esperado })),
        requests: (r.pedidos ?? []).map((q: any): BoardRequest => ({ id: q.id, reason: q.motivo, requestedAt: q.pedido_a, who: q.quien, station: q.barra ?? null, own: !!q.propio, saleAt: q.venta_a, total: q.total, method: q.metodo ?? null, items: toItems(q.productos) })),
      });
    } catch (e) { return fail(isNetwork(e) ? 'Sin señal.' : (e as Error).message); }
  },
  async decide(requestId: string, approve: boolean, note?: string): Promise<Result> {
    await bound;
    try { await rpc('bar_void_decide', { p_request: requestId, p_approve: approve, p_note: note?.trim() || null }, 10000, currentUser()); void remoteStore.sync(); return ok(undefined); }
    catch (e) { return fail(isNetwork(e) ? 'Sin señal: probá de nuevo.' : (e as Error).message); }
  },
  /** Retirar plata de la caja de otra persona. `ref` identifica el retiro: reintentar nunca lo duplica. */
  async withdraw(shiftId: string, amount: number, ref: string, note?: string): Promise<Result<{ expected: number }>> {
    await bound;
    try { const r = await rpc('bar_withdraw', { p_event: activeEventId, p_shift: shiftId, p_amount: amount, p_ref: ref, p_note: note?.trim() || null }, 10000, currentUser()); return ok({ expected: r.esperado }); }
    catch (e) { return fail(isNetwork(e) ? 'Sin señal: probá de nuevo (no se retira dos veces).' : (e as Error).message); }
  },
  /** Encargado o dueño: cerrar la caja de otra persona (por ejemplo si se fue sin cerrarla). */
  async closeOther(shiftId: string, counted: number, note?: string): Promise<Result<{ expected: number; counted: number; difference: number }>> {
    await bound;
    try { const r = await rpc('bar_shift_close', { p_event: activeEventId, p_counted: counted, p_note: note?.trim() || null, p_shift: shiftId }, 10000, currentUser()); return ok({ expected: r.esperado, counted: r.contado, difference: r.diferencia }); }
    catch (e) { return fail(isNetwork(e) ? 'Sin señal: el cierre necesita señal.' : (e as Error).message); }
  },
  /** Encargado o dueño: inventario de los productos que se cuentan. */
  async stock(): Promise<Result<StockRow[]>> {
    await bound;
    try { return ok(parseStock(await rpc('bar_stock_status', { p_event: activeEventId }, 10000, currentUser()))); }
    catch (e) { return fail(isNetwork(e) ? 'Sin señal.' : (e as Error).message); }
  },
  /** Cuántas quedan de cada producto que se cuenta (para "quedan 3" y "agotado" en la caja). */
  async stockLeft(): Promise<Result<Record<string, StockLeft>>> {
    await bound;
    try { return ok(parseStockLeft(await rpc('bar_stock_left', { p_event: activeEventId }, 10000, currentUser()))); }
    catch (e) { return fail(isNetwork(e) ? 'Sin señal.' : (e as Error).message); }
  },
  /** Cargar un conteo. `items[].ref` identifica cada renglón: reintentar nunca lo duplica. */
  async countStock(kind: StockKind, items: { productId: string; qty: number; ref: string }[], note?: string): Promise<Result<{ saved: number }>> {
    await bound;
    try {
      const r = await rpc('bar_stock_count', { p_event: activeEventId, p_kind: kind, p_items: items.map((i) => ({ product_id: i.productId, qty: i.qty, ref: i.ref })), p_note: note?.trim() || null }, 15000, currentUser());
      return ok({ saved: r.guardados });
    } catch (e) { return fail(isNetwork(e) ? 'Sin señal: probá de nuevo (no se carga dos veces).' : (e as Error).message); }
  },
  /** Dueño: marcar qué productos se cuentan y cuántas unidades gasta cada venta. */
  async setTracking(productId: string, track: boolean, units: number): Promise<Result> {
    await bound;
    try { await rpc('set_bar_stock_tracking', { p_event: activeEventId, p_product: productId, p_track: track, p_units: units }, 10000, currentUser()); void remoteStore.sync(); void invalidate('refs'); return ok(undefined); }
    catch (e) { return fail(isNetwork(e) ? 'Sin conexión.' : (e as Error).message); }
  },
  /** Dueño: todas las cajas de la noche con los números para detectar problemas. */
  async control(): Promise<Result<Record<string, any>>> {
    await bound;
    try { return ok(await rpc('bar_control', { p_event: activeEventId }, 15000, authStore.snapshot()?.id ?? null)); }
    catch (e) { return fail(isNetwork(e) ? 'Sin conexión.' : (e as Error).message); }
  },
  async review(shiftId: string, note: string): Promise<Result> {
    await bound;
    try { await rpc('bar_shift_review', { p_shift: shiftId, p_note: note }, 10000, authStore.snapshot()?.id ?? null); return ok(undefined); }
    catch (e) { return fail(isNetwork(e) ? 'Sin conexión.' : (e as Error).message); }
  },
  async setLead(userId: string, lead: boolean): Promise<Result> {
    await bound;
    try { await rpc('set_bar_lead', { p_event: activeEventId, p_user: userId, p_lead: lead }, 10000, authStore.snapshot()?.id ?? null); void remoteStore.sync(); void invalidate('refs'); return ok(undefined); }
    catch (e) { return fail(isNetwork(e) ? 'Sin conexión.' : (e as Error).message); }
  },

  async summary(): Promise<Result<Record<string, any>>> {
    await bound;
    // El resumen se mira desde el panel (no hay una barra "abierta" con usuario atado): vale la sesión que está activa ahora.
    try { return ok(await rpc('bar_summary', { p_event: activeEventId }, 15000, authStore.snapshot()?.id ?? null)); }
    catch (e) { return fail(isNetwork(e) ? 'Sin conexión.' : (e as Error).message); }
  },
};

/** Lo que descuenta un beneficio sobre el pedido (mismo cálculo que la base, para mostrarlo antes). */
export function perkDiscount(perk: BarPerk | null | undefined, lines: { productId: string; category: string; price: number; quantity: number }[]): number {
  if (!perk) return 0;
  if (perk.kind === 'producto') return lines.filter((l) => l.productId === perk.productId).reduce((a, l) => a + l.price * Math.min(l.quantity, perk.quantity), 0);
  const base = lines.filter((l) => !perk.category || l.category === perk.category).reduce((a, l) => a + l.price * l.quantity, 0);
  return Math.min(base, perk.pct ? Math.round((base * perk.pct) / 100) : perk.amount ?? 0);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void bar.sync(); });
  setInterval(() => { if (navigator.onLine && readQueue().length) void bar.sync(); }, 20_000);
}
