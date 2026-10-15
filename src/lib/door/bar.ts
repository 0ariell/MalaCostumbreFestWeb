/**
 * Barra (plan 14 · N4): registrar lo que se vendió para tener la plata contabilizada.
 *  - Venta común: productos → Efectivo o Transferencia. Sin QR.
 *  - Con QR (consumición incluida o beneficios): se escanea, se ve el saldo y los beneficios, y se
 *    descuenta; lo que falte se paga en efectivo o transferencia.
 *  - Sin señal: las ventas comunes quedan en una cola en el celular (con su hora real) y se suben solas.
 *    Cada venta lleva una referencia única: reintentar nunca registra dos veces.
 */
import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { remoteStore } from '@/lib/data/supabase/store';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface BarPerk { linkId: string; kind: 'producto' | 'descuento'; title: string; productId: string | null; productName: string | null; quantity: number; pct: number | null; amount: number | null; category: string | null }
export interface BarClient { ticketId: string; name: string; type: string; seatRole: string | null; walletId: string | null; balance: number | null; initial: number | null; perks: BarPerk[] }
interface BarResult { saleId: string; total: number; discount: number; fromWallet: number; extra: number; balance: number | null; repeated: boolean; queued?: boolean }
export type BarMethod = 'efectivo' | 'qr_mp';
interface Queued { ref: string; items: { product_id: string; quantity: number }[]; method: BarMethod; station: string; at: string; attempts?: number; nextTryAt?: number; lastError?: string; uploadStarted?: boolean; undoRequested?: boolean }

const QUEUE_KEY = 'mc-bar-queue';
const REASONS: Record<string, string> = {
  formato: 'Eso no es un QR de Mala Costumbre.',
  no_existe: 'La entrada no existe.',
  firma_invalida: 'QR falso o adulterado.',
  vencido: 'QR vencido (captura). Pedile que abra "Mis entradas".',
  anulada: 'Entrada anulada: no tiene saldo.',
};

async function rpc(fn: string, body: unknown, timeout = 10000) {
  const token = await auth.accessToken();
  if (!token) throw Object.assign(new Error('Tu sesión venció. Volvé a ingresar.'), { kind: 'auth' });
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(String(data?.message || 'No se pudo completar.').replace(/^Sin permiso$/, 'Tu usuario no tiene permiso de barra.')), { kind: 'server' });
  return data;
}
const isNetwork = (e: unknown) => e instanceof TypeError || (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError';

function readQueue(): Queued[] { try { const value = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } }
function writeQueue(q: Queued[]): boolean {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); }
  catch { listeners.forEach((fn) => fn()); return false; }
  listeners.forEach((fn) => fn());
  return true;
}
const listeners = new Set<() => void>();
let syncing = false;
type UploadOutcome = { started: boolean; uploaded: boolean; storageOk: boolean; stop: boolean };
const uploads = new Map<string, Promise<UploadOutcome>>();

function removeQueued(ref: string): boolean {
  return writeQueue(readQueue().filter((x) => x.ref !== ref));
}

function upload(q: Queued): Promise<UploadOutcome> {
  const running = uploads.get(q.ref);
  if (running) return running;

  // El microtask permite publicar la operación en `uploads` antes del primer await.
  // Así un "deshacer" simultáneo siempre puede esperarla y decidir con su resultado.
  const job = Promise.resolve().then(async (): Promise<UploadOutcome> => {
    // Se persiste antes del pedido: si se pierde la respuesta o la app se recarga, no podemos
    // asegurar que la venta no llegó y "deshacer" deberá consultar al servidor.
    const marked = writeQueue(readQueue().map((x) => x.ref === q.ref ? { ...x, uploadStarted: true } : x));
    if (!marked) return { started: false, uploaded: false, storageOk: false, stop: true };
    try {
      await rpc('bar_charge_v2', { p_event: activeEventId, p_wallet: null, p_items: q.items, p_method: q.method, p_station: q.station, p_ref: q.ref, p_perk: null, p_at: q.at });
      const storageOk = removeQueued(q.ref);
      return { started: true, uploaded: true, storageOk, stop: !storageOk };
    } catch (e) {
      if (isNetwork(e)) return { started: true, uploaded: false, storageOk: true, stop: true };
      const attempts = (q.attempts ?? 0) + 1;
      const delay = Math.min(5 * 60_000, 5_000 * 2 ** Math.min(attempts - 1, 6));
      const storageOk = writeQueue(readQueue().map((x) => x.ref === q.ref ? { ...x, attempts, nextTryAt: Date.now() + delay, lastError: (e as Error).message } : x));
      return { started: true, uploaded: false, storageOk, stop: !storageOk || (e as { kind?: string }).kind === 'auth' };
    }
  });
  uploads.set(q.ref, job);
  void job.finally(() => { if (uploads.get(q.ref) === job) uploads.delete(q.ref); });
  return job;
}

function toResult(r: Record<string, any>): BarResult {
  return { saleId: r.sale_id, total: r.total, discount: r.discount ?? 0, fromWallet: r.from_wallet, extra: r.extra, balance: r.balance ?? null, repeated: !!r.repetido };
}

export const bar = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  pending: () => readQueue().length,

  async lookup(raw: string): Promise<Result<BarClient>> {
    try {
      const r = await rpc('bar_lookup_v2', { p_token: raw });
      if (!r?.ok) return fail(REASONS[r?.reason] ?? 'No se pudo leer el QR.');
      return ok({
        ticketId: r.ticket_id, name: r.name, type: r.type, seatRole: r.seat_role, walletId: r.wallet_id, balance: r.balance, initial: r.initial,
        perks: (r.perks ?? []).map((p: any) => ({ linkId: p.link_id, kind: p.kind, title: p.title, productId: p.product_id, productName: p.product_name, quantity: p.quantity, pct: p.pct, amount: p.amount, category: p.category })),
      });
    } catch (e) {
      return fail(isNetwork(e) ? 'Sin señal: no se puede ver el saldo. Cobrá todo aparte.' : (e as Error).message);
    }
  },

  /** Registra la venta. Sin señal y sin QR: queda en cola y se sube sola (no se pierde ni se duplica). */
  async charge(input: { walletId: string | null; items: { productId: string; quantity: number }[]; method: BarMethod; station: string; ref: string; perkId?: string | null }): Promise<Result<BarResult>> {
    const items = input.items.map((i) => ({ product_id: i.productId, quantity: i.quantity }));
    const at = new Date().toISOString();
    const usesQr = !!input.walletId || !!input.perkId;
    if (!usesQr && typeof navigator !== 'undefined' && navigator.onLine === false) return this.enqueue({ ref: input.ref, items, method: input.method, station: input.station, at });
    try {
      const r = await rpc('bar_charge_v2', {
        p_event: activeEventId, p_wallet: input.walletId, p_items: items, p_method: input.method, p_station: input.station,
        p_ref: input.ref, p_perk: input.perkId ?? null, p_at: at,
      });
      void remoteStore.sync();
      return ok(toResult(r));
    } catch (e) {
      if (isNetwork(e) && !usesQr) return this.enqueue({ ref: input.ref, items, method: input.method, station: input.station, at });
      return fail(isNetwork(e) ? 'Sin señal: no se pudo usar el saldo. Probá de nuevo (no se cobra dos veces) o cobrá todo aparte.' : (e as Error).message);
    }
  },

  enqueue(q: Queued): Result<BarResult> {
    const current = readQueue();
    if (current.some((x) => x.ref === q.ref)) return ok({ saleId: q.ref, total: 0, discount: 0, fromWallet: 0, extra: 0, balance: null, repeated: true, queued: true });
    if (!writeQueue([...current, q])) return fail('El celular no pudo guardar la venta. Liberá espacio del navegador y volvé a cobrarla.');
    return ok({ saleId: q.ref, total: 0, discount: 0, fromWallet: 0, extra: 0, balance: null, repeated: false, queued: true });
  },

  /** Sube las ventas hechas sin señal. Devuelve cuántas subió. */
  async sync(): Promise<number> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    if (syncing) return 0;   // una subida a la vez
    syncing = true;
    try { return await this.syncNow(); } finally { syncing = false; }
  },
  async syncNow(): Promise<number> {
    let n = 0;
    for (const q of readQueue()) {
      // La cola pudo cambiar mientras se subía una venta anterior. Una venta que el
      // operador ya deshizo no debe revivir desde esta copia vieja del recorrido.
      const current = readQueue().find((candidate) => candidate.ref === q.ref);
      if (!current) continue;
      if (current.undoRequested) {
        try {
          await rpc('bar_void', { p_ref: current.ref });
          if (!removeQueued(current.ref)) break;
          void remoteStore.sync();
        } catch { break; }
        continue;
      }
      if ((current.nextTryAt ?? 0) > Date.now()) continue;
      const outcome = await upload(current);
      if (outcome.uploaded && outcome.storageOk) n++;
      if (outcome.stop) break;
    }
    if (n) void remoteStore.sync();
    return n;
  },

  /** Deshacer la última venta (si todavía estaba en cola, se saca de la cola). */
  async undo(ref: string): Promise<Result> {
    const inFlight = uploads.get(ref);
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
      await rpc('bar_void', { p_ref: ref });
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
    try { return ok(await rpc('bar_summary', { p_event: activeEventId }, 15000)); }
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
