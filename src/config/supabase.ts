/** Public project identifiers. Environment variables can override these defaults. */
export const supabaseUrl = (import.meta.env.PUBLIC_SUPABASE_URL || 'https://tdjcdjnonufvieicazxz.supabase.co').replace(/\/$/, '');
export const supabaseKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || import.meta.env.PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_BZloWSGlhXLHfDc0_9tCLQ_D9qyAvB3';
/** La fiesta real. */
export const realEventId = import.meta.env.PUBLIC_EVENT_ID || 'd7138412-78d0-4091-831a-7864c674dc00';

/**
 * Modo prueba: el navegador guarda en qué fiesta de prueba está (lo pone /prueba y lo saca "Salir de la prueba").
 * Mientras está, toda la web, el panel, la puerta y la barra trabajan sobre esa fiesta.
 */
export const SANDBOX_KEY = 'mc-prueba';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function readSandbox(): string | null {
  if (typeof window === 'undefined') return null;
  try { const v = localStorage.getItem(SANDBOX_KEY); return v && UUID_RE.test(v) ? v : null; } catch { return null; }
}
export const sandboxEventId = readSandbox();

/**
 * Varias fechas: el panel, la puerta y la barra trabajan sobre la fecha que se eligió en este celular
 * ("¿Qué fecha?", /panel/fechas). Sin elegir, la fiesta principal.
 */
export const FECHA_KEY = 'mc-fecha';
function readChosen(): string | null {
  if (typeof window === 'undefined') return null;
  // La fecha elegida es del equipo (panel, puerta, barra). La web pública sigue con la fiesta principal hasta que
  // tenga su propio selector de fechas: elegir el 27 en el panel no puede cambiar lo que ve un comprador en ese celular.
  if (!/^\/(panel|staff)(\/|$)/.test(window.location?.pathname ?? '')) return null;
  try { const v = localStorage.getItem(FECHA_KEY); return v && UUID_RE.test(v) ? v : null; } catch { return null; }
}
export const chosenEventId = readChosen();
/** Evento provisionado; los permisos y consultas quedan limitados a él. */
export const activeEventId = sandboxEventId ?? chosenEventId ?? realEventId;

/** Cambia la fecha de este celular y recarga en `next` (los datos, permisos y colas son por fecha). */
export function chooseEvent(id: string, next = '/panel') {
  try {
    if (id === realEventId) localStorage.removeItem(FECHA_KEY); else localStorage.setItem(FECHA_KEY, id);
    localStorage.setItem(`${FECHA_KEY}-elegida`, '1');
    localStorage.removeItem('mc-auth-roles');
    sessionStorage.clear();
  } catch { /* sin almacenamiento: queda la principal */ }
  location.href = next;
}
/** Seguir con la fecha que ya está abierta: no hace falta recargar. */
export function markEventChosen() {
  try { localStorage.setItem(`${FECHA_KEY}-elegida`, '1'); } catch { /* sin almacenamiento */ }
}
/** ¿Esta persona ya eligió fecha en este celular? (si no, el panel pregunta cuando hay más de una). */
export function hasChosenEvent(): boolean {
  try { return !!localStorage.getItem(`${FECHA_KEY}-elegida`); } catch { return true; }
}

// Cada pedido a la base dice en qué fiesta está: así un QR de otra fecha (o de la prueba) no pasa en la puerta ni
// en la barra. Solo a la API de datos; las funciones tienen su propia lista de encabezados.
if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !(window as any).__mcSandboxFetch) {
  (window as any).__mcSandboxFetch = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith(`${supabaseUrl}/rest/v1/`)) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      headers.set('x-mc-evento', activeEventId);
      return original(input, { ...init, headers });
    }
    return original(input, init);
  };
}
