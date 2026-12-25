/**
 * Mide la web pública (sin Google ni cookies de terceros): cada página vista, cada botón o link tocado
 * y hasta dónde baja la gente. Se manda en tandas a la base; si falla, no pasa nada.
 * No mide robots ni navegadores automáticos, ni la fiesta de prueba se mezcla con la real (va a su propio evento).
 */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { FECHA_PATH } from '@/lib/domain/boot';
import { clickLabel, deviceOf, scrollSteps, sectionOf, sourceOf } from './describe';

type Kind = 'vista' | 'clic' | 'scroll';
interface Hit { kind: Kind; path: string; target?: string | null; section?: string | null; source?: string | null; referrer?: string | null; ts: number }

const VISITOR = 'mc-visitante';
const SESSION = 'mc-sesion';
const id = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
function stored(storage: Storage | undefined, key: string): string {
  try {
    const v = storage?.getItem(key);
    if (v && /^[A-Za-z0-9-]{8,64}$/.test(v)) return v;
    const next = id();
    storage?.setItem(key, next);
    return next;
  } catch { return id(); }
}

export function startTracking() {
  if (typeof window === 'undefined' || (window as any).__mcTrack || navigator.webdriver) return;
  (window as any).__mcTrack = true;
  const visitor = stored(window.localStorage, VISITOR);
  const fresh = (() => { try { return !sessionStorage.getItem(SESSION); } catch { return true; } })();
  const session = stored(window.sessionStorage, SESSION);
  const device = deviceOf(window.innerWidth, matchMedia('(pointer: coarse)').matches);
  // Un link de fecha (/fecha/27-11, /e/<nombre>) es la portada: se cuenta como "/" (la fecha ya va en la visita).
  const path = FECHA_PATH.test(location.pathname) ? '/' : location.pathname;
  const queue: Hit[] = [];
  // Si la persona ingresó con su cuenta, la visita queda a su nombre. Al irse no hay tiempo de pedirlo: se usa el último.
  let token: string | null = null;
  const refreshToken = () => auth.accessToken().then((t) => { token = t; }, () => undefined);
  void refreshToken();

  async function flush(leaving = false) {
    // Primera visita a una página que no es la portada: todavía no se sabe de qué fiesta es. Espera en la cola.
    if (!queue.length || !activeEventId) return;
    const batch = queue.splice(0, 40);
    const now = Date.now();
    if (!leaving) await refreshToken();
    const events = batch.map(({ ts, ...h }) => ({ ...h, ago: Math.max(0, now - ts) }));
    fetch(`${supabaseUrl}/rest/v1/rpc/track_page_events`, {
      method: 'POST', keepalive: true,
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token || supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_event: activeEventId, p_visitor: visitor, p_session: session, p_device: device, p_events: events }),
    }).catch(() => undefined);
    if (queue.length) void flush(leaving);
  }

  const origin = fresh ? sourceOf(new URL(location.href), document.referrer) : { source: null, referrer: null };
  queue.push({ kind: 'vista', path, ...origin, ts: Date.now() });

  document.addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest?.('a,button,summary,[role=button],[role=tab],[data-track],select,input[type=checkbox],input[type=radio]');
    if (!el) return;
    queue.push({ kind: 'clic', path, target: clickLabel(el), section: sectionOf(el), ts: Date.now() });
    // Un link que saca de la página se manda ya, antes de irse.
    if (el instanceof HTMLAnchorElement && el.href && !el.getAttribute('href')?.startsWith('#')) void flush(true);
  }, { capture: true, passive: true });

  const reached = new Set<number>();
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      for (const step of scrollSteps(window.scrollY, window.innerHeight, document.documentElement.scrollHeight)) {
        if (reached.has(step)) continue;
        reached.add(step);
        queue.push({ kind: 'scroll', path, target: String(step), ts: Date.now() });
      }
    });
  }, { passive: true });

  // Cada 20 s (antes 5 s): menos pedidos a la base; al salir de la página o tocar un link se manda igual (plan F4.7).
  setInterval(() => { void flush(); }, 20000);
  setTimeout(() => { void flush(); }, 1200);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(true); });
  window.addEventListener('pagehide', () => { void flush(true); });
}
