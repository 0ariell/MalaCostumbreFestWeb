/**
 * Analíticas de la web (solo dueños): visitas, páginas, clics por parte de la página, de dónde llega la gente
 * y cuántos de los que entran terminan comprando. El servidor ya descuenta al equipo.
 */
export interface VisitPoint { t: string; visitors: number; views: number }
export interface PageRow { path: string; views: number; visitors: number }
export interface ClickRow { target: string; section: string | null; path: string; clicks: number; visitors: number }
export interface ScrollRow { path: string; step: number; visitors: number }
export interface SiteAnalytics {
  visitors: number; sessions: number; views: number; clicks: number; signedIn: number; live: number;
  series: VisitPoint[]; pages: PageRow[]; clicksTop: ClickRow[]; scroll: ScrollRow[];
  sources: { name: string; visits: number }[]; landings: { path: string; visits: number }[];
  devices: Record<string, number>;
  funnel: { entered: number; picked: number; checkout: number; purchases: number; buyers: number };
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

export function parseSiteAnalytics(r: Record<string, any> | null | undefined): SiteAnalytics {
  const f = r?.embudo ?? {};
  return {
    visitors: num(r?.visitantes), sessions: num(r?.sesiones), views: num(r?.vistas), clicks: num(r?.clics), signedIn: num(r?.con_cuenta), live: num(r?.en_vivo),
    series: arr(r?.serie).map((p) => ({ t: String(p.t), visitors: num(p.visitantes), views: num(p.vistas) })),
    pages: arr(r?.paginas).map((p) => ({ path: String(p.path ?? '/'), views: num(p.vistas), visitors: num(p.visitantes) })),
    clicksTop: arr(r?.clics_top).map((c) => ({ target: String(c.target ?? 'Sin nombre'), section: c.section ? String(c.section) : null, path: String(c.path ?? '/'), clicks: num(c.clics), visitors: num(c.visitantes) })),
    scroll: arr(r?.scroll).map((s) => ({ path: String(s.path ?? '/'), step: num(s.hasta), visitors: num(s.visitantes) })),
    sources: arr(r?.fuentes).map((s) => ({ name: String(s.fuente ?? 'Directo'), visits: num(s.visitas) })),
    landings: arr(r?.entradas).map((s) => ({ path: String(s.path ?? '/'), visits: num(s.visitas) })),
    devices: Object.fromEntries(Object.entries(r?.dispositivos ?? {}).map(([k, v]) => [k, num(v)])),
    funnel: { entered: num(f.entraron), picked: num(f.eligieron), checkout: num(f.checkout), purchases: num(f.compras), buyers: num(f.compradores) },
  };
}

/** Cómo se llama cada página para alguien que no programa. */
const PAGE_NAMES: [RegExp, string][] = [
  [/^\/$/, 'Portada'], [/^\/checkout/, 'Pago (checkout)'], [/^\/mi-cuenta/, 'Mis entradas'], [/^\/login/, 'Ingresar'],
  [/^\/registro/, 'Crear cuenta'], [/^\/restablecer/, 'Cambiar contraseña'], [/^\/premios/, 'Premios'], [/^\/beneficio/, 'Reclamar regalo'],
  [/^\/qr/, 'Ver QR'], [/^\/cornudos/, 'Cornudos e infieles'], [/^\/arrepentimiento/, 'Botón de arrepentimiento'],
  [/^\/terminos/, 'Términos'], [/^\/privacidad/, 'Privacidad'], [/^\/prueba/, 'Entorno de prueba'],
];
export const pageName = (path: string) => PAGE_NAMES.find(([re]) => re.test(path))?.[1] ?? path;

/** Las partes de la página con más clics, sumando lo que se tocó adentro de cada una. */
export function clicksBySection(rows: ClickRow[]): { name: string; path: string; clicks: number }[] {
  const map = new Map<string, { name: string; path: string; clicks: number }>();
  for (const r of rows) {
    const name = r.section ?? 'Sin parte';
    const key = `${r.path}·${name}`;
    const cur = map.get(key) ?? { name, path: r.path, clicks: 0 };
    cur.clicks += r.clicks;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.clicks - a.clicks);
}

/** Qué porcentaje de las visitas a una página bajó hasta cada escalón (25, 50, 75 y 100 %). */
export function scrollFor(rows: ScrollRow[], path: string, sessions: number): { step: number; share: number; visitors: number }[] {
  return [25, 50, 75, 100].map((step) => {
    const visitors = rows.find((r) => r.path === path && r.step === step)?.visitors ?? 0;
    return { step, visitors, share: sessions ? Math.min(1, visitors / sessions) : 0 };
  });
}

export const share = (part: number, total: number) => (total > 0 ? part / total : 0);
