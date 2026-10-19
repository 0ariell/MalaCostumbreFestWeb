/**
 * Barra (plan 14 · N4): registrar lo que se vendió para tener la plata contabilizada.
 *  - Venta común: productos → Efectivo o Transferencia. Sin QR.
 *  - Con QR (consumición incluida o beneficios): se escanea, se ve el saldo y los beneficios, y se
 *    descuenta; lo que falte se paga en efectivo o transferencia.
 *  - Sin señal: las ventas comunes quedan en una cola en el celular (con su hora real) y se suben solas.
 *    Cada venta lleva una referencia única: reintentar nunca registra dos veces.
 */
import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth, authStore } from '@/lib/data/auth';
import { remoteStore } from '@/lib/data/supabase/store';
import { money } from '@/lib/domain/money';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface BarPerk { linkId: string; kind: 'producto' | 'descuento'; title: string; productId: string | null; productName: string | null; quantity: number; pct: number | null; amount: number | null; category: string | null }
export interface BarClient { ticketId: string; name: string; type: string; seatRole: string | null; walletId: string | null; balance: number | null; initial: number | null; perks: BarPerk[]; dni?: string; fijo: boolean }
interface BarResult { saleId: string; total: number; discount: number; fromWallet: number; extra: number; balance: number | null; repeated: boolean; queued?: boolean }
export type BarMethod = 'efectivo' | 'qr_mp';
interface Queued { ref: string; items: { product_id: string; quantity: number }[]; total?: number; method: BarMethod; station: string; at: string; attempts?: number; nextTryAt?: number; lastError?: string; uploadStarted?: boolean; undoRequested?: boolean }

const QUEUE_KEY = 'mc-bar-queue';
const MIGRATION_KEY = `${QUEUE_KEY}:migration`;
const REASONS: Record<string, string> = {
  formato: 'Eso no es un QR de Mala Costumbre.',
  no_existe: 'La entrada no existe.',
  firma_invalida: 'QR falso o adulterado.',
  vencido: 'QR vencido (captura). Pedile que abra "Mis entradas".',
  anulada: 'Entrada anulada: no tiene saldo.',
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
  if (!res.ok) throw Object.assign(new Error(String(data?.message || 'No se pudo completar.').replace(/^Sin permiso$/, 'Tu usuario no tiene permiso de barra.')), { kind: 'server' });
  return data;
}
const isNetwork = (e: unknown) => e instanceof TypeError || (e as { kind?: string })?.kind === 'token' || (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError';

function readQueue(key = boundQueueKey): Queued[] {
  if (!key) return [];
  try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
}
function writeQueue(q: Queued[], key = boundQueueKey, notify = true): boolean {
  if (!key) return false;
  try { localStorage.setItem(key, JSON.stringify(q)); }
  catch { listeners.forEach((fn) => fn()); return false; }
  if (notify && key === boundQueueKey) listeners.forEach((fn) => fn());
  return true;
}
function migrateLegacy(targetKey: string) {
  try {
    const legacyRaw = localStorage.getItem(QUEUE_KEY);
    if (!legacyRaw) return;
    const legacy = JSON.parse(legacyRaw) as Queued[];
    if (!Array.isArray(legacy)) return;
    const claimedBy = localStorage.getItem(MIGRATION_KEY);
    if (claimedBy && claimedBy !== targetKey) return;
    if (!claimedBy) localStorage.setItem(MIGRATION_KEY, targetKey);
    const targetRaw = localStorage.getItem(targetKey);
    const target = targetRaw ? JSON.parse(targetRaw) as Queued[] : [];
    if (!Array.isArray(target)) return;
    const merged = [...target];
    const refs = new Set(target.map((item) => item.ref));
    for (const item of legacy) if (!refs.has(item.ref)) { refs.add(item.ref); merged.push(item); }
    localStorage.setItem(targetKey, JSON.stringify(merged));
    try { localStorage.removeItem(QUEUE_KEY); }
    catch { /* se vuelve a fusionar por referencia al próximo inicio */ }
  } catch { /* se reintenta al volver a vincular la cuenta */ }
}
const listeners = new Set<() => void>();
let syncing = false;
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
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeReview(items: ReviewItem[]) {
  const key = reviewKey();
  if (!key) return;
  try { localStorage.setItem(key, JSON.stringify(items)); } catch { /* sin almacenamiento */ }
  listeners.forEach((fn) => fn());
}

function removeQueued(ref: string, key = boundQueueKey): boolean {
  return writeQueue(readQueue(key).filter((x) => x.ref !== ref), key);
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
    const marked = writeQueue(readQueue(key).map((x) => x.ref === q.ref ? { ...x, uploadStarted: true } : x), key);
    if (!marked) return { started: false, uploaded: false, storageOk: false, stop: true };
    try {
      await rpc('bar_charge_v2', { p_event: activeEventId, p_wallet: null, p_items: q.items, p_method: q.method, p_station: q.station, p_ref: q.ref, p_perk: null, p_at: q.at }, 10000, userId);
      const storageOk = removeQueued(q.ref, key);
      return { started: true, uploaded: true, storageOk, stop: !storageOk };
    } catch (e) {
      if (isNetwork(e)) return { started: true, uploaded: false, storageOk: true, stop: true };
      // Un producto que ya no está en la carta (lo borraron mientras esta venta esperaba señal) no se arregla reintentando:
      // se saca de la cola para que no frene al resto ni bloquee el cierre de caja, y queda anotada para que un dueño la cargue.
      if ((e as { kind?: string }).kind === 'server' && /no est[aá] en la carta/i.test((e as Error).message)) {
        const removed = removeQueued(q.ref, key);
        if (removed) writeReview([...readReview(), { ref: q.ref, message: `Una venta${q.total ? ` de ${money(q.total)}` : ''} no se pudo cargar: un producto ya no está en la carta.`, at: Date.now() }]);
        return { started: true, uploaded: false, storageOk: removed, stop: !removed };
      }
      const attempts = (q.attempts ?? 0) + 1;
      const delay = Math.min(5 * 60_000, 5_000 * 2 ** Math.min(attempts - 1, 6));
      const storageOk = writeQueue(readQueue(key).map((x) => x.ref === q.ref ? { ...x, attempts, nextTryAt: Date.now() + delay, lastError: (e as Error).message } : x), key);
      return { started: true, uploaded: false, storageOk, stop: !storageOk || (e as { kind?: string }).kind === 'auth' };
    }
  });
  uploads.set(uploadKey, job);
  void job.finally(() => { if (uploads.get(uploadKey) === job) uploads.delete(uploadKey); });
  return job;
}

function toResult(r: Record<string, any>): BarResult {
  return { saleId: r.sale_id, total: r.total, discount: r.discount ?? 0, fromWallet: r.from_wallet, extra: r.extra, balance: r.balance ?? null, repeated: !!r.repetido };
}

export const bar = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  pending: () => readQueue().length,
  /** Deshacer que no se pudo cumplir solo: hay que avisarle a un dueño para que la anule desde el panel. */
  reviewCount: () => readReview().length,
  clearReview() { writeReview([]); },
  bindUser(userId: string | null) {
    if (!userId) {
      boundUserId = null;
      boundQueueKey = null;
    } else {
      const nextKey = queueKey(userId);
      migrateLegacy(nextKey);
      boundUserId = userId;
      boundQueueKey = nextKey;
    }
    listeners.forEach((fn) => fn());
  },

  async lookup(raw: string): Promise<Result<BarClient>> {
    try {
      const r = await rpc('bar_lookup_v2', { p_token: raw });
      if (!r?.ok) return fail(REASONS[r?.reason] ?? 'No se pudo leer el QR.');
      return ok({
        ticketId: r.ticket_id, name: r.name, dni: r.dni ?? undefined, fijo: raw.split('.')[2] === 'S', type: r.type, seatRole: r.seat_role, walletId: r.wallet_id, balance: r.balance, initial: r.initial,
        perks: (r.perks ?? []).map((p: any) => ({ linkId: p.link_id, kind: p.kind, title: p.title, productId: p.product_id, productName: p.product_name, quantity: p.quantity, pct: p.pct, amount: p.amount, category: p.category })),
      });
    } catch (e) {
      return fail(isNetwork(e) ? 'Sin señal: no se puede ver el saldo. Cobrá todo aparte.' : (e as Error).message);
    }
  },

  /** Registra la venta. Sin señal y sin QR: queda en cola y se sube sola (no se pierde ni se duplica). */
  async charge(input: { walletId: string | null; total?: number; items: { productId: string; quantity: number }[]; method: BarMethod; station: string; ref: string; perkId?: string | null }): Promise<Result<BarResult>> {
    const items = input.items.map((i) => ({ product_id: i.productId, quantity: i.quantity }));
    const at = new Date().toISOString();
    const usesQr = !!input.walletId || !!input.perkId;
    if (!usesQr && typeof navigator !== 'undefined' && navigator.onLine === false) return this.enqueue({ ref: input.ref, items, total: input.total, method: input.method, station: input.station, at });
    try {
      const r = await rpc('bar_charge_v2', {
        p_event: activeEventId, p_wallet: input.walletId, p_items: items, p_method: input.method, p_station: input.station,
        p_ref: input.ref, p_perk: input.perkId ?? null, p_at: at,
      });
      void remoteStore.sync();
      return ok(toResult(r));
    } catch (e) {
      if (isNetwork(e) && !usesQr) return this.enqueue({ ref: input.ref, items, total: input.total, method: input.method, station: input.station, at });
      return fail(isNetwork(e) ? 'Sin señal: no se pudo usar el saldo. Probá de nuevo (no se cobra dos veces) o cobrá todo aparte.' : (e as Error).message);
    }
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
    if (!boundUserId || !boundQueueKey) return 0;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    if (syncing) return 0;   // una subida a la vez
    syncing = true;
    try { return await this.syncNow(); } finally { syncing = false; }
  },
  async syncNow(): Promise<number> {
    const expectedUserId = boundUserId;
    const expectedQueueKey = boundQueueKey;
    if (!expectedUserId || !expectedQueueKey || authStore.snapshot()?.id !== expectedUserId) return 0;
    let n = 0;
    for (const q of readQueue(expectedQueueKey)) {
      if (boundUserId !== expectedUserId || boundQueueKey !== expectedQueueKey) break;
      // La cola pudo cambiar mientras se subía una venta anterior. Una venta que el
      // operador ya deshizo no debe revivir desde esta copia vieja del recorrido.
      const current = readQueue(expectedQueueKey).find((candidate) => candidate.ref === q.ref);
      if (!current) continue;
      if (current.undoRequested) {
        try {
          await rpc('bar_void', { p_ref: current.ref }, 10000, expectedUserId);
          if (!removeQueued(current.ref, expectedQueueKey)) break;
          void remoteStore.sync();
        } catch (e) {
          // Sin señal o sin permiso: se corta y se reintenta después. Un rechazo del servidor no se arregla esperando.
          if (isNetwork(e) || (e as { kind?: string }).kind !== 'server') break;
          if (!removeQueued(current.ref, expectedQueueKey)) break;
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

  /** Deshacer la última venta (si todavía estaba en cola, se saca de la cola). */
  async undo(ref: string): Promise<Result> {
    const currentQueueKey = boundQueueKey;
    const currentUserId = boundUserId;
    if (!currentQueueKey || !currentUserId) return fail('Tu sesión todavía no está lista. Volvé a intentar.');
    const inFlight = uploads.get(`${currentQueueKey}:${ref}`);
    const outcome = inFlight ? await inFlight : null;
    const queued = readQueue().find((x) => x.ref === ref);
    const mayHaveReachedServer = !!outcome?.started || !!queued?.uploadStarted;

    // Sin subida en curso ni confirmación del servidor, alcanza con quitarla del teléfono.
    if (queued && !mayHaveReachedServer) {
      if (!removeQueued(ref)) return fail('El celular no pudo quitar la venta pendiente. Liberá espacio del navegador y volvé a deshacerla.');
      return ok(undefined);
    }

    // La intención también queda guardada. Si se corta la conexión o se recarga la app,
    // la sincronización reintentará bar_void y jamás volverá a subir esta referencia.
    if (queued && !queued.undoRequested) {
      const marked = writeQueue(readQueue().map((x) => x.ref === ref ? { ...x, undoRequested: true } : x));
      if (!marked) return fail('El celular no pudo preparar el deshacer. Liberá espacio del navegador y volvé a intentarlo.');
    }

    // Si la subida estaba en curso, esperamos su resultado. Si llegó al servidor (o ya no
    // estaba en la cola), anulamos por referencia; bar_void es idempotente.
    try {
      await rpc('bar_void', { p_ref: ref }, 10000, currentUserId);
      if (readQueue().some((x) => x.ref === ref) && !removeQueued(ref)) {
        return fail('La venta se deshizo, pero el celular no pudo limpiar el pendiente. Liberá espacio y volvé a intentarlo.');
      }
      void remoteStore.sync();
      return ok(undefined);
    }
    catch (e) { return fail(isNetwork(e) ? 'Sin señal: probá de nuevo en un rato.' : (e as Error).message); }
  },

  /** Cierre de caja: lo contado contra lo que registró el sistema en efectivo. */
  async close(station: string, counted: number): Promise<Result<{ systemCash: number; countedCash: number; difference: number }>> {
    if (readQueue().some((q) => q.station === station)) return fail('Todavía hay ventas de esta barra por subir. Conectá el celular y subilas antes de cerrar caja.');
    try {
      const r = await rpc('bar_close', { p_event: activeEventId, p_station: station, p_counted: counted });
      return ok({ systemCash: r.system_cash, countedCash: r.counted_cash, difference: r.difference });
    } catch (e) { return fail(isNetwork(e) ? 'Sin señal: el cierre necesita señal.' : (e as Error).message); }
  },

  async summary(): Promise<Result<Record<string, any>>> {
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
