export interface ErrorLog {
  id: string;
  fingerprint: string;
  at: string;
  firstAt: string;
  count: number;
  source: string;
  area: string;
  path: string;
  summary: string;
  explanation: string;
  message: string;
  stack?: string;
}

const KEY = 'mc-developer-error-log-v1';
const MAX = 200;
const listeners = new Set<() => void>();
let cache: ErrorLog[] | null = null;

function emit() { listeners.forEach((listener) => listener()); }

function read(): ErrorLog[] {
  if (cache) return cache;
  if (typeof localStorage === 'undefined') return [];
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '[]');
    cache = Array.isArray(value) ? value.filter((x): x is ErrorLog => !!x && typeof x === 'object' && typeof x.message === 'string') : [];
    return cache;
  } catch { return []; }
}

function write(logs: ErrorLog[]) {
  cache = logs.slice(0, MAX);
  if (typeof localStorage === 'undefined') return;
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* el log no debe romper la aplicación */ }
  emit();
}

function textOf(error: unknown) {
  if (error instanceof Error) return { message: error.message || error.name, stack: error.stack };
  return { message: String(error), stack: undefined };
}

function classify(message: string, area: string) {
  const text = `${message} ${area}`.toLowerCase();
  if (text.includes('schema cache') || text.includes('does not exist') || text.includes('owner_operations')) {
    return { summary: 'La base no tiene una función o tabla actualizada', explanation: 'El frontend está llamando algo que todavía no existe en la base publicada. Revisá y aplicá la migración correspondiente en Supabase.' };
  }
  if (text.includes('mercado pago') || text.includes('mercadopago') || text.includes('conciliar')) {
    return { summary: 'Falló la conexión con Mercado Pago', explanation: 'La operación no pudo consultar o confirmar el estado del pago. Revisá la conexión, las credenciales y reintentá.' };
  }
  if (text.includes('cors') || text.includes('access-control') || text.includes('origin')) {
    return { summary: 'El navegador bloqueó la petición', explanation: 'El origen de esta pantalla no estaba habilitado para el endpoint. Revisá los orígenes permitidos y volvé a intentar.' };
  }
  if (text.includes('timeout') || text.includes('tardó') || text.includes('timed out')) {
    return { summary: 'La operación superó el tiempo de espera', explanation: 'El servidor o un servicio externo no respondió a tiempo. Revisá los logs y reintentá cuando la conexión esté estable.' };
  }
  if (text.includes('permission') || text.includes('rls') || text.includes('permiso') || text.includes('403')) {
    return { summary: 'El usuario no tiene permiso para esta operación', explanation: 'La pantalla intentó leer o modificar algo que la sesión actual no puede usar. Revisá el rol y las políticas de la base.' };
  }
  if (text.includes('network') || text.includes('fetch') || text.includes('señal') || text.includes('cargar los datos')) {
    return { summary: 'No se pudo conectar con el servidor', explanation: 'La aplicación no recibió una respuesta válida. Revisá la conexión y probá nuevamente.' };
  }
  if (text.includes('invalid') || text.includes('inválid') || text.includes('validation')) {
    return { summary: 'La operación recibió datos inválidos', explanation: 'Algún valor no cumple las reglas esperadas. Revisá los campos y el formato antes de reintentar.' };
  }
  return { summary: `Error en ${area || 'la aplicación'}`, explanation: 'La operación no terminó correctamente. Revisá el detalle técnico y reproducí la acción para confirmar si vuelve a ocurrir.' };
}

export function recordError(error: unknown, context: Record<string, string> = {}) {
  if (typeof window === 'undefined') return;
  const raw = textOf(error);
  const message = raw.message.slice(0, 1000);
  const area = context.area || context.origen || 'aplicación';
  const source = context.source || context.origen || 'frontend';
  const path = location.pathname;
  const fingerprint = `${area}|${message}`;
  const now = new Date().toISOString();
  const logs = read();
  const previous = logs.find((log) => log.fingerprint === fingerprint);
  if (previous) {
    write(logs.map((log) => log.id === previous.id ? { ...log, at: now, count: log.count + 1, stack: raw.stack ? raw.stack.slice(0, 6000) : log.stack } : log));
    return;
  }
  const kind = classify(message, area);
  write([{
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fingerprint,
    at: now,
    firstAt: now,
    count: 1,
    source,
    area,
    path,
    summary: kind.summary,
    explanation: kind.explanation,
    message,
    stack: raw.stack?.slice(0, 6000),
  }, ...logs]);
}

export function getErrorLogs() { return read(); }
export function subscribeErrorLogs(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); }
export function clearErrorLogs() { write([]); }
