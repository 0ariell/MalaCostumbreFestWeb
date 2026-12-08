/**
 * Errores (plan 13 · B.4): enterarse antes que el cliente.
 *  - ErrorBoundary: si una pantalla falla, se ve un aviso con "Reintentar" en vez de quedar en blanco.
 *  - reportError: manda el error a Sentry (proyecto "web" de la organización malacostumbre) solo desde el dominio real,
 *    nunca desde desarrollo ni pruebas. No usa la librería de Sentry (cero KB extra): un pedido al endpoint de sobres.
 *    El DSN no es secreto (va en la web por diseño de Sentry); PUBLIC_SENTRY_DSN lo reemplaza y "off" lo apaga.
 *  - Antes de mandar se tachan DNIs, mails, teléfonos y tokens.
 */
import { Component, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { recordError } from './errorLog';

const SENTRY_DSN = 'https://8122284a4c5732537cdfb490c6598bbb@o4512567503486976.ingest.us.sentry.io/4512567526293504';
const envDsn = import.meta.env.PUBLIC_SENTRY_DSN as string | undefined;
const DSN = envDsn === 'off' ? undefined : envDsn || SENTRY_DSN;
/** Solo el sitio publicado reporta: desarrollo, vista previa y pruebas e2e no llenan Sentry. */
export const reportsFrom = (host: string) => host === 'malacostumbrefest.com.ar' || host.endsWith('.malacostumbrefest.com.ar');
const RELEASE = (import.meta.env.PUBLIC_RELEASE as string | undefined) || 'web';

interface Target { url: string; key: string }
function parseDsn(dsn?: string): Target | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\//, '');
    if (!u.username || !project) return null;
    return { url: `${u.protocol}//${u.host}/api/${project}/envelope/`, key: u.username };
  } catch { return null; }
}
const target = typeof window !== 'undefined' && reportsFrom(location.hostname) ? parseDsn(DSN) : null;

/** Tacha datos personales y credenciales de cualquier texto antes de que salga del navegador. */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[mail]')
    .replace(/\b(eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g, '[token]')
    .replace(/\b(sb_(?:secret|publishable)_[\w-]+|APP_USR-[\w-]+)\b/g, '[clave]')
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}\b/g, '[dni]')
    .replace(/\+?\d[\d\s-]{8,}\d/g, '[tel]');
}

let sent = 0;
/** Reporta un error (máximo 20 por página para no gastar la cuota). */
function reportError(error: unknown, context: Record<string, string> = {}) {
  if (typeof window !== 'undefined' && import.meta.env.DEV) console.error(error, context);
  recordError(error, context);
  if (!target || typeof window === 'undefined' || sent >= 20) return;
  sent++;
  const err = error instanceof Error ? error : new Error(String(error));
  const event = {
    event_id: crypto.randomUUID().replace(/-/g, ''),
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    release: RELEASE,
    environment: location.hostname.includes('localhost') ? 'local' : 'production',
    request: { url: scrub(location.origin + location.pathname) },
    tags: { area: location.pathname.split('/')[1] || 'inicio', ...context },
    exception: { values: [{ type: err.name, value: scrub(err.message), stacktrace: err.stack ? { frames: scrub(err.stack).split('\n').slice(0, 30).reverse().map((l) => ({ function: l.trim() })) } : undefined }] },
  };
  const body = `${JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString() })}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}`;
  void fetch(`${target.url}?sentry_key=${target.key}&sentry_version=7`, { method: 'POST', body, keepalive: true }).catch(() => undefined);
}

if (typeof window !== 'undefined' && target) {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message, { origen: 'window' }));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason, { origen: 'promesa' }));
}

/** Si lo de adentro falla, muestra un aviso con Reintentar (y lo reporta). `resetKey` lo reinicia al navegar. */
export class ErrorBoundary extends Component<{ children: ReactNode; area: string; resetKey?: unknown }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { reportError(error, { area: this.props.area, componente: (info.componentStack || '').split('\n')[1]?.trim() || '' }); }
  componentDidUpdate(prev: { resetKey?: unknown }) { if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    const moduleLoadError = /dynamically imported module|failed to fetch.*module/i.test(this.state.error.message);
    return (
      <div role="alert" className="rounded-[var(--radius-box)] border border-bad/40 bg-bad/8 px-4 py-4">
        <p className="font-semibold">Algo falló en esta pantalla.</p>
        <p className="mt-1 text-sm text-muted">No se perdió nada de lo guardado. Probá de nuevo; si sigue, recargá la página.</p>
        {this.props.area.startsWith('panel/') && <a href="/panel/developer" className="mt-2 inline-flex text-sm font-semibold text-chrome hover:underline">Ver registro Developer</a>}
        {import.meta.env.DEV && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-muted">Detalle técnico (solo desarrollo)</summary><pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap rounded-[var(--radius-ctl)] bg-black/20 p-2 text-xs text-muted">{this.state.error.message}</pre></details>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => moduleLoadError ? location.reload() : this.setState({ error: null })} className="inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-ctl)] border border-line-strong px-4 text-sm font-semibold hover:bg-surface-2">Reintentar</button>
          <button type="button" onClick={() => location.reload()} className="inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-ctl)] px-4 text-sm font-semibold text-muted hover:bg-surface-2">Recargar la página</button>
        </div>
      </div>
    );
  }
}

/** Envuelve una isla entera (plan 13 · B.4 web): si falla, aviso con Reintentar en vez de pantalla en blanco. */
export function withBoundary<P extends object>(Inner: ComponentType<P>, area: string) {
  const Wrapped = (props: P) => <ErrorBoundary area={area}><Inner {...props} /></ErrorBoundary>;
  Wrapped.displayName = `withBoundary(${Inner.displayName || Inner.name || 'Isla'})`;
  return Wrapped;
}
