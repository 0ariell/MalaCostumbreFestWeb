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
/** Evento provisionado; los permisos y consultas quedan limitados a él. */
export const activeEventId = sandboxEventId ?? realEventId;

// En modo prueba, cada pedido a la base dice en qué fiesta está: así un QR real no pasa en la prueba
// (ni uno de prueba en la real). Solo a la API de datos; las funciones tienen su propia lista de encabezados.
if (sandboxEventId && typeof window !== 'undefined' && !(window as any).__mcSandboxFetch) {
  (window as any).__mcSandboxFetch = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith(`${supabaseUrl}/rest/v1/`)) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      headers.set('x-mc-evento', sandboxEventId);
      return original(input, { ...init, headers });
    }
    return original(input, init);
  };
}
