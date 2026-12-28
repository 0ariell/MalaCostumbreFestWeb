import type { Settings } from './types';

type GateSettings = Pick<Settings, 'siteGateEnabled' | 'siteGateUntil'>;

/** Astro genera archivos .html; el navegador navega por rutas limpias. Ambos representan la misma pantalla. */
export function normalizeSitePath(pathname: string): string {
  const raw = pathname.split(/[?#]/, 1)[0] || '/';
  const withoutIndex = raw.replace(/\/index\.html$/i, '/');
  const withoutHtml = withoutIndex.replace(/\.html$/i, '');
  const withoutTrailingSlash = withoutHtml.replace(/\/+$/, '');
  return withoutTrailingSlash || '/';
}

/** Rutas disponibles mientras la portada pública está cerrada. Panel y staff validan sus propios permisos. */
export function isSiteGateAllowedPath(pathname: string): boolean {
  const path = normalizeSitePath(pathname);
  return path === '/'
    // Páginas legales (arrepentimiento, términos, privacidad) y el QR de una entrada ya emitida: no se pueden cerrar.
    // La de "no encontrado" no dice nada de ninguna fecha.
    || ['/login', '/registro', '/restablecer', '/arrepentimiento', '/terminos', '/privacidad', '/qr', '/mi-cuenta', '/404'].includes(path)
    || /^\/(panel|staff|prueba)(\/|$)/.test(path);
}

/** Páginas que no pueden funcionar si el navegador bloquea los datos del sitio: sin ellos no hay sesión ni carrito entre páginas. */
export function needsSiteStorage(pathname: string): boolean {
  const path = normalizeSitePath(pathname);
  return ['/checkout', '/login', '/registro', '/mi-cuenta', '/premios', '/beneficio', '/cornudos'].includes(path)
    || /^\/(panel|staff|prueba)(\/|$)/.test(path);
}

/**
 * Saca de una página ya armada el control de la pantalla de espera (F4.1). Lo usa el Worker cuando la base dice que ninguna fecha está
 * en espera: la página se ve enseguida, sin "Comprobando acceso…". null si la página no lo tiene entero.
 */
export function openSiteGate(html: string): string | null {
  const from = html.indexOf(GATE_START);
  const to = html.indexOf(GATE_END);
  const open = html.match(/<html\b[^>]*>/)?.[0];
  if (from < 0 || to < from || !open?.includes('site-gate-checking')) return null;
  return (html.slice(0, from) + html.slice(to + GATE_END.length)).replace(open, open.replace('site-gate-checking', ''));
}
/** Marcas que BaseLayout deja alrededor del control. */
export const GATE_START = '<!--espera-->';
export const GATE_END = '<!--/espera-->';

export function siteGateDeadline(settings: GateSettings): number {
  if (!settings.siteGateEnabled || !settings.siteGateUntil) return 0;
  const until = Date.parse(settings.siteGateUntil);
  return Number.isFinite(until) ? until : 0;
}

export function isSiteGateActive(settings: GateSettings, now = Date.now()): boolean {
  return siteGateDeadline(settings) > now;
}
