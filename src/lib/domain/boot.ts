import type { PublicHome } from './publicHome';

/**
 * Portada con los datos en el HTML (plan de escalado F4.4). El Worker de "/" mete en la página, como JSON, lo mismo que
 * la web pedía al cargar: la portada (`public_home`), el catálogo de la fecha (`ticket_catalog`) y lo publicado en
 * "Editar la web" (`web_public`). Así la portada arranca sin esos tres pedidos.
 *
 * El caché de Cloudflare guarda "/" sin mirar lo que va después del "?": una visita a `/?fecha=27-11` puede recibir la
 * página armada para otra fecha. Por eso la web usa estos datos SOLO si son de la fecha que se pidió y recientes; si no,
 * los pide como siempre. `?ssr=0` apaga todo (interruptor de vuelta atrás mientras conviven las dos formas).
 */
export interface Boot {
  v: 1;
  /** La fecha pedida en el link (`?fecha=`), tal cual, o null si es la portada sin fecha. */
  fecha: string | null;
  home: PublicHome;
  /** Filas de ticket_catalog de home.event (falta si no hay fecha o si no se pudo leer). */
  catalog?: unknown;
  /** Respuesta de web_public de home.event (null = nada publicado; falta si no se pudo leer). */
  published?: unknown;
}

export const BOOT_ID = 'mc-boot';
/** Hasta cuánto puede tener el dato metido en la página (el caché lo guarda hasta 30 s; el resto es margen de reloj). Corto a propósito: si el dueño activa la pantalla de espera o se agota una tanda, la página vieja deja de usarse enseguida. */
export const BOOT_MAX_AGE_MS = 60_000;

const norm = (fecha: string | null | undefined) => fecha?.trim() || null;

/** El bloque que el Worker agrega antes de `</head>`. No se ejecuta (es JSON) y `<` va escapado: no puede cerrar la etiqueta. */
export function bootTag(boot: Boot): string {
  const json = JSON.stringify(boot).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `<script type="application/json" id="${BOOT_ID}">${json}</script>`;
}

export function injectBoot(html: string, boot: Boot): string {
  const at = html.indexOf('</head>');
  return at < 0 ? html : html.slice(0, at) + bootTag(boot) + html.slice(at);
}

/** ¿Sirve este dato para esta visita? Misma fecha pedida, reciente y sin `?ssr=0`. */
export function validBoot(raw: unknown, search: string, now: number): Boot | null {
  const params = new URLSearchParams(search);
  if (params.get('ssr') === '0' || !raw || typeof raw !== 'object') return null;
  const boot = raw as Boot;
  if (boot.v !== 1 || norm(boot.fecha) !== norm(params.get('fecha'))) return null;
  const home = boot.home;
  if (!home || !Array.isArray(home.events) || !('event' in home)) return null;
  const at = Date.parse(home.server_now);
  if (!Number.isFinite(at) || Math.abs(now - at) > BOOT_MAX_AGE_MS) return null;
  return boot;
}

/** Lee el bloque de la página una sola vez (las relecturas de la portada siempre van a la base). */
export function takeBoot(): Boot | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(BOOT_ID);
  if (!el) return null;
  el.remove();
  try { return validBoot(JSON.parse(el.textContent || 'null'), location.search, Date.now()); } catch { return null; }
}
