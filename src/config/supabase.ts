/** Public project identifiers. Environment variables can override these defaults. */
import { linkFecha, peekBootEventId, readPrincipalMeta } from '@/lib/domain/boot';
export const MALACOSTUMBRE_BACKEND = 'https://tdjcdjnonufvieicazxz.supabase.co';
export const supabaseUrl = (import.meta.env.PUBLIC_SUPABASE_URL || MALACOSTUMBRE_BACKEND).replace(/\/$/, '');
export const supabaseKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || import.meta.env.PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_BZloWSGlhXLHfDc0_9tCLQ_D9qyAvB3';
/**
 * La fecha principal: la que se abre cuando nadie eligió fecha (ni el link, ni este celular, ni la prueba).
 * La decide la base (`principal_event`: la próxima a la venta; si no hay, la última que pasó), no el código (F6.2).
 * El navegador recuerda la última que le dijo la base; `PUBLIC_EVENT_ID` solo sirve para un build propio sin base.
 */
export const PRINCIPAL_KEY = 'mc-principal';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function readPrincipal(): string {
  if (typeof window !== 'undefined') {
    try { const v = localStorage.getItem(PRINCIPAL_KEY); if (v && UUID_RE.test(v)) return v; } catch { /* sin almacenamiento */ }
    // Primera visita: la que el Worker dejó en la página (sin eso, se pregunta y se recarga una vez).
    const v = readPrincipalMeta();
    if (v) return v;
  }
  return import.meta.env.PUBLIC_EVENT_ID || '';
}
export const principalEventId = readPrincipal();

/**
 * Modo prueba: el navegador guarda en qué fiesta de prueba está (lo pone /prueba y lo saca "Salir de la prueba").
 * Mientras está, toda la web, el panel, la puerta y la barra trabajan sobre esa fiesta.
 */
export const SANDBOX_KEY = 'mc-prueba';
function readSandbox(): string | null {
  if (typeof window === 'undefined') return null;
  try { const v = localStorage.getItem(SANDBOX_KEY); return v && UUID_RE.test(v) ? v : null; } catch { return null; }
}
export const sandboxEventId = readSandbox();

/**
 * Varias fechas: el panel, la puerta y la barra trabajan sobre la fecha que se eligió en este celular
 * ("¿Qué fecha?", /panel/fechas). Sin elegir, la fecha principal.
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

/**
 * Web pública con varias fechas: qué fiesta muestra esta pestaña.
 *  1. el link: `/fecha/27-11`, `/e/<nombre>` o `?fecha=<id|día|nombre>`. El Worker ya lo resolvió y viene en la página
 *     (F6.1); si no (sin Worker o datos viejos), con la lista de fechas guardada en el celular, y si tampoco, la portada
 *     lo resuelve con `public_home`;
 *  2. la fecha que la persona venía mirando en esta pestaña (así la compra y Mis entradas siguen en la misma);
 *  3. la próxima fecha a la venta (lista guardada de la última visita); 4. la fiesta principal.
 */
export const WEB_FECHA_KEY = 'mc-fecha-web';
export const PUBLIC_EVENTS_KEY = 'mc-fechas-publicas';
export interface PublicEventLite { id: string; slug: string; startsAt: string; nameSlug?: string }
/** "27-11" en hora argentina: el link corto de cada fecha. */
export function slugOf(iso: string): string {
  // El día de la noche: una fiesta de madrugada (antes de las 8) lleva el link del día anterior (/fecha/27-11).
  const d = new Date(new Date(iso).getTime() - 8 * 3600e3);
  if (Number.isNaN(d.getTime())) return '';
  const p = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' }).formatToParts(d);
  return `${p.find((x) => x.type === 'day')?.value}-${p.find((x) => x.type === 'month')?.value}`;
}
/** Una fiesta terminó cuando pasaron 18 h desde que empezó. */
export const eventEnded = (startsAt: string, now = Date.now(), endsAt?: string | null) =>
  (endsAt ? Date.parse(endsAt) : Date.parse(startsAt) + 18 * 3600e3) <= now;
export function cachedPublicEvents(): PublicEventLite[] {
  if (typeof window === 'undefined') return [];
  try { const v = JSON.parse(localStorage.getItem(PUBLIC_EVENTS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** Fecha pedida por el link que todavía no se pudo resolver (primera visita): la portada la resuelve y recarga una vez. */
export let pendingWebSlug: string | null = null;
function rememberWebEvent(id: string) {
  try { sessionStorage.setItem(WEB_FECHA_KEY, id); localStorage.setItem(`${WEB_FECHA_KEY}-compartida`, JSON.stringify({ id, at: Date.now() })); } catch { /* sin almacenamiento */ }
}
function readWebEvent(): string | null {
  if (typeof window === 'undefined' || /^\/(panel|staff)(\/|$)/.test(window.location?.pathname ?? '')) return null;
  const list = cachedPublicEvents().filter((e) => !eventEnded(e.startsAt));
  try {
    const asked = linkFecha(window.location.pathname, window.location.search) ?? '';
    if (asked) {
      const id = peekBootEventId() ?? (UUID_RE.test(asked) ? asked : list.find((e) => e.slug === asked.replace('/', '-') || e.nameSlug === asked)?.id);
      if (id) { rememberWebEvent(id); return id; }
      pendingWebSlug = asked;
    }
    // La que venía mirando, salvo que ya haya terminado (la lista guardada no la tiene más).
    const kept = sessionStorage.getItem(WEB_FECHA_KEY);
    if (kept && UUID_RE.test(kept) && (!list.length || list.some((e) => e.id === kept))) return kept;
    // Otra pestaña del mismo navegador (link del mail de confirmación, vuelta de Mercado Pago): la fecha elegida hace menos de un día.
    const shared = JSON.parse(localStorage.getItem(`${WEB_FECHA_KEY}-compartida`) || 'null') as { id?: string; at?: number } | null;
    if (shared?.id && UUID_RE.test(shared.id) && Date.now() - Number(shared.at) < 864e5 && (!list.length || list.some((e) => e.id === shared.id))) {
      sessionStorage.setItem(WEB_FECHA_KEY, shared.id);
      return shared.id;
    }
  } catch { /* sin almacenamiento */ }
  return list[0]?.id ?? null;
}
export const webEventId = readWebEvent();

/** Evento provisionado; los permisos y consultas quedan limitados a él. */
export let activeEventId = sandboxEventId ?? chosenEventId ?? webEventId ?? principalEventId;

/**
 * Se abrió la fecha principal (nadie eligió otra): se le pregunta a la base cuál es hoy y se recuerda para la próxima
 * (sin recargar: la puerta o la barra no se cortan en medio de la noche). Si este navegador todavía no la conocía,
 * recarga una vez para arrancar en ella. En la portada no se pregunta: elige su fecha con `public_home` (y sigue
 * abriendo sin pedidos extra a la base).
 */
const onHome = typeof window !== 'undefined' && (window.location?.pathname === '/' || !!linkFecha(window.location?.pathname ?? '', window.location?.search ?? ''));
if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !onHome && !sandboxEventId && !chosenEventId && !webEventId) {
  void (async () => {
    try {
      const r = await fetch(`${supabaseUrl}/rest/v1/rpc/principal_event`, { method: 'POST', headers: { apikey: supabaseKey, 'Content-Type': 'application/json' }, body: '{}' });
      const id = r.ok ? await r.json() : null;
      if (typeof id !== 'string' || !UUID_RE.test(id)) return;
      localStorage.setItem(PRINCIPAL_KEY, id);
      if (!principalEventId && !sessionStorage.getItem(`${PRINCIPAL_KEY}-recargada`)) {
        sessionStorage.setItem(`${PRINCIPAL_KEY}-recargada`, '1');
        location.reload();
      }
    } catch { /* sin señal o sin almacenamiento: sigue con la que tenía */ }
  })();
}

/** Se ejecuta en portada antes de cargar su catálogo, cuenta y analíticas. */
export function selectPublicHomeEvent(id: string) {
  activeEventId = id;
  rememberWebEvent(id);
}

/** Cambia la fecha de este celular y recarga en `next` (los datos, permisos y colas son por fecha). */
export function chooseEvent(id: string, next = '/panel') {
  try {
    localStorage.setItem(FECHA_KEY, id);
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
// en la barra. Solo a la API de datos; las funciones tienen su propia lista de encabezados. La web pública no lo
// manda (salvo en la prueba): un encabezado propio obliga al navegador a una consulta previa en cada pedido.
const teamPage = typeof window !== 'undefined' && /^\/(panel|staff)(\/|$)/.test(window.location?.pathname ?? '');
if (typeof window !== 'undefined' && typeof window.fetch === 'function' && (teamPage || sandboxEventId) && !(window as any).__mcSandboxFetch) {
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
