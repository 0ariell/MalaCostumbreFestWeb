/**
 * Cliente de datos único (plan de escalado F5.1). Todas las llamadas a la base pasan por acá en vez de repetir el
 * `fetch` en cada módulo: sesión, tiempo máximo, cancelación, reintento de lecturas, errores con su código
 * (docs/errores.md) y paginación.
 *
 * Reglas:
 *  - El mensaje de error que devuelve la base ya está escrito para la persona; si no viene, se usa `failMessage`.
 *  - El `code` del error (sqlstate de Postgres, `MC###` o `PGRST###`) viaja en el Result: la pantalla decide por código,
 *    nunca por texto.
 *  - Códigos propios del cliente: `OFFLINE` (sin conexión o sin respuesta a tiempo), `SERVER` (el servidor falló sin
 *    explicar), `ABORT` (la pantalla canceló).
 *  - Solo se reintenta lo que se pide con `retry` (lecturas): una escritura nunca se repite sola.
 */
import { supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';

export const SESSION_EXPIRED = 'Tu sesión venció. Volvé a ingresar.';

export interface CallOptions {
  /** Sin sesión (clave pública): para la web pública. Por defecto pide sesión y falla si venció. */
  anon?: boolean;
  /** Tiempo máximo en ms (por defecto 20 s). */
  timeoutMs?: number;
  /** Para cancelar desde la pantalla (por ejemplo, al salir). */
  signal?: AbortSignal;
  /** Reintentos ante falta de conexión o error 5xx (solo lecturas). Espera 0,5 s, 1 s, 2 s… */
  retry?: number;
  /** Mensaje si la base no explicó el error. */
  failMessage?: string;
  /** Mensaje si no hubo conexión. */
  offlineMessage?: string;
  /** Mensaje si se acabó el tiempo máximo (por defecto, el de sin conexión). El código sigue siendo `OFFLINE`. */
  timeoutMessage?: string;
  /** Mensaje para un 403 sin texto de la base. */
  forbiddenMessage?: string;
}

export interface Page<T> { rows: T[]; total: number | null; next: number | null }

const FAIL = 'No se pudo completar. Probá de nuevo.';
const OFFLINE = 'No hay conexión. Probá de nuevo.';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Une la cancelación de la pantalla con el tiempo máximo. */
function signalFor(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  const any = (AbortSignal as unknown as { any?: (s: AbortSignal[]) => AbortSignal }).any;
  if (any) return any([signal, timeout]);
  const ctrl = new AbortController();
  const abort = () => {
    ctrl.abort();
    signal.removeEventListener('abort', abort);
    timeout.removeEventListener('abort', abort);
  };
  signal.addEventListener('abort', abort, { once: true });
  timeout.addEventListener('abort', abort, { once: true });
  return ctrl.signal;
}

async function headers(opts: CallOptions): Promise<Record<string, string> | null> {
  // Anónimo: solo la clave pública en `apikey`, sin `Authorization` (como el resto de la web pública).
  if (opts.anon) return { apikey: supabaseKey, 'Content-Type': 'application/json' };
  const token = await auth.accessToken();
  if (!token) return null;
  return { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

type Raw = { ok: true; res: Response; data: unknown } | { ok: false; result: Result<never>; retryable: boolean };

async function once(path: string, init: RequestInit, opts: CallOptions): Promise<Raw> {
  const h = await headers(opts);
  if (!h) return { ok: false, result: fail(SESSION_EXPIRED, 'PGRST301'), retryable: false };
  let res: Response;
  const signal = signalFor(opts.timeoutMs ?? 20000, opts.signal);
  try {
    res = await fetch(`${supabaseUrl}${path}`, { ...init, headers: { ...h, ...(init.headers as Record<string, string> | undefined) }, signal });
  } catch {
    // Cancelada por la pantalla: no es un error de conexión y no se reintenta.
    if (opts.signal?.aborted) return { ok: false, result: fail('Cancelado.', 'ABORT'), retryable: false };
    const message = signal.aborted && opts.timeoutMessage ? opts.timeoutMessage : opts.offlineMessage ?? OFFLINE;
    return { ok: false, result: fail(message, 'OFFLINE'), retryable: true };
  }
  let text: string;
  try { text = await res.text(); } catch {
    // Se cortó mientras llegaba la respuesta: no es una respuesta vacía.
    return { ok: false, result: fail(opts.offlineMessage ?? OFFLINE, 'OFFLINE'), retryable: true };
  }
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (res.ok) return { ok: true, res, data };
  // PostgREST explica en `message`; las Edge Functions, en `error`.
  const body = (data && typeof data === 'object' ? data : {}) as { code?: string; message?: string; error?: unknown };
  // Sin código de la base: 401 = sesión vencida, 403 = sin permiso, servidor caído o saturado = SERVER.
  const server = res.status >= 500 || res.status === 408 || res.status === 429;
  // Toda sesión vencida o inválida (401, PGRST301/302/303) llega como PGRST301.
  const expired = res.status === 401 || /^PGRST30\d$/.test(body.code ?? '');
  const code = expired ? 'PGRST301' : body.code || (res.status === 403 ? '42501' : server ? 'SERVER' : undefined);
  const message = expired ? SESSION_EXPIRED
    : body.message || (typeof body.error === 'string' && body.error) || (res.status === 403 && opts.forbiddenMessage) || opts.failMessage || FAIL;
  return { ok: false, result: fail(String(message), code), retryable: res.status >= 500 };
}

async function call(path: string, init: RequestInit, opts: CallOptions): Promise<Raw> {
  const tries = Math.max(0, opts.retry ?? 0);
  let last: Raw | null = null;
  for (let i = 0; i <= tries; i++) {
    if (i > 0) await sleep(500 * 2 ** (i - 1));
    last = await once(path, init, opts);
    if (last.ok || !last.retryable) return last;
  }
  return last!;
}

/** Llama a una función de la base (`/rest/v1/rpc/<fn>`). */
export async function rpc<T = unknown>(fn: string, body: Record<string, unknown> = {}, opts: CallOptions = {}): Promise<Result<T>> {
  const r = await call(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) }, opts);
  return r.ok ? ok(r.data as T) : r.result;
}

/**
 * Cualquier otra ruta de Supabase (`/rest/v1/<tabla>?...`, `/functions/v1/<función>`), con el mismo manejo de sesión,
 * tiempo y errores. Para leer listas largas, mejor `select` (pagina).
 */
export async function request<T = unknown>(path: string, init: RequestInit = {}, opts: CallOptions = {}): Promise<Result<T>> {
  const r = await call(path, init, opts);
  return r.ok ? ok(r.data as T) : r.result;
}

/**
 * Lee una tabla con paginación (`/rest/v1/<tabla>?<query>`). `query` va sin `limit`/`offset`: los pone `from` y
 * `size`. Devuelve las filas, el total (si la base lo informa) y desde dónde sigue (`next`, null si no hay más).
 */
export async function select<T = unknown>(table: string, query: string, page: { from?: number; size?: number } = {}, opts: CallOptions = {}): Promise<Result<Page<T>>> {
  const from = Math.max(0, page.from ?? 0);
  const size = Math.min(Math.max(1, page.size ?? 500), 1000);
  const r = await call(`/rest/v1/${table}?${query}`, {
    method: 'GET', headers: { Range: `${from}-${from + size - 1}`, 'Range-Unit': 'items', Prefer: 'count=exact' },
  }, opts);
  if (!r.ok) return r.result;
  const rows = Array.isArray(r.data) ? r.data as T[] : [];
  const m = /\/(\d+|\*)$/.exec(r.res.headers.get('Content-Range') ?? '');
  const total = m && m[1] !== '*' ? Number(m[1]) : null;
  const end = from + rows.length;
  // Con total, sigue mientras falten filas (aunque la base corte antes por su propio máximo); sin total, si vino llena.
  const next = total !== null ? (end < total && rows.length > 0 ? end : null) : (rows.length === size ? end : null);
  return ok({ rows, total, next });
}
