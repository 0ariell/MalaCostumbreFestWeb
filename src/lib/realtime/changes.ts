/**
 * Cambios en tiempo real para el equipo: la base avisa por el canal privado "cambios:<fiesta>" QUÉ tabla cambió
 * (nunca los datos). Cada pantalla se anota con las tablas que muestra y vuelve a pedir lo suyo, con sus permisos.
 * Un solo canal por pestaña, abierto mientras haya alguien escuchando. Si se corta, al volver avisa "todo cambió"
 * para recuperar lo que pasó en el medio; mientras tanto cada pantalla sigue con su consulta de respaldo.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { openLiveChannel, type LiveChannel, type LiveStatus } from './live';

export type ChangeStatus = LiveStatus | 'apagado';
type Listener = { tables: Set<string> | null; fn: (tables: Set<string>) => void };

/** Junta los avisos que llegan casi juntos (una venta toca orders, tickets y batches) en un solo refresco. */
export const COALESCE_MS = 150;

const listeners = new Set<Listener>();
const statusListeners = new Set<() => void>();
let channel: LiveChannel | null = null;
let status: ChangeStatus = 'apagado';
let pending = new Set<string>();
let everything = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let wasConnected = false;
let closeTimer: ReturnType<typeof setTimeout> | null = null;

function setStatus(next: ChangeStatus) {
  if (next === status) return;
  status = next;
  statusListeners.forEach((fn) => fn());
}

/** Reparte lo acumulado a quien muestra alguna de esas tablas. */
export function flushChanges() {
  timer = null;
  const tables = pending;
  const all = everything;
  pending = new Set();
  everything = false;
  for (const l of [...listeners]) {
    if (all || !l.tables || [...l.tables].some((t) => tables.has(t))) l.fn(all ? new Set(['*']) : tables);
  }
}

/** Anota un cambio (lo usa el canal y, en pruebas, se llama directo). `'*'` = no sé qué cambió: refrescar todo. */
export function noteChange(table: string) {
  if (table === '*') everything = true; else pending.add(table);
  if (!timer) timer = setTimeout(flushChanges, COALESCE_MS);
}

function open() {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  if (channel || typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
  channel = openLiveChannel({
    topic: `cambios:${activeEventId}`,
    token: () => auth.accessToken(),
    onStatus: (s) => {
      // Al reconectar se pudieron perder avisos: todos refrescan una vez.
      if (s === 'conectado' && wasConnected) noteChange('*');
      if (s === 'conectado') wasConnected = true;
      setStatus(s);
    },
    onMessage: (event, payload) => {
      if (event === 'cambio' && typeof payload.t === 'string') noteChange(payload.t);
    },
  });
}

function closeSoon() {
  // Cambiar de sección desmonta y vuelve a montar: se espera un poco antes de cortar el canal.
  if (closeTimer || listeners.size) return;
  closeTimer = setTimeout(() => {
    closeTimer = null;
    if (listeners.size || !channel) return;
    channel.close(); channel = null; wasConnected = false; setStatus('apagado');
  }, 5000);
}

/** Escucha cambios de esas tablas (o de todas con null). Devuelve cómo dejar de escuchar. */
export function onChanges(tables: string[] | null, fn: (tables: Set<string>) => void): () => void {
  const l: Listener = { tables: tables ? new Set(tables) : null, fn };
  listeners.add(l);
  open();
  return () => { listeners.delete(l); closeSoon(); };
}

export const changesStatus = () => status;
export const isLive = () => status === 'conectado';
export function subscribeStatus(fn: () => void) { statusListeners.add(fn); return () => { statusListeners.delete(fn); }; }

/** Estado del canal para mostrar "En vivo" en pantalla. */
export function useLiveStatus(): ChangeStatus {
  return useSyncExternalStore(subscribeStatus, changesStatus, () => 'apagado' as ChangeStatus);
}

/**
 * Vuelve a cargar una pantalla cuando cambian sus tablas. Además, como respaldo:
 *  - cada `fallbackMs` si el canal no está conectado (con canal, cada 2 minutos por las dudas);
 *  - al volver a la pestaña.
 * Con la pestaña oculta no carga: al volver, refresca una vez.
 */
export function useLiveRefresh(tables: string[], reload: () => void, fallbackMs = 20_000) {
  const fn = useRef(reload);
  fn.current = reload;
  const key = tables.join(',');
  useEffect(() => {
    // Sin tablas no hay nada que escuchar: ni canal en vivo ni respaldo.
    if (!key) return;
    let missed = false;
    const run = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') { missed = true; return; }
      missed = false;
      fn.current();
    };
    const off = onChanges(key.split(','), run);
    const tick = setInterval(() => { if (!isLive()) run(); }, fallbackMs);
    const safety = setInterval(run, 120_000);
    const visible = () => { if (document.visibilityState === 'visible' && (missed || !isLive())) run(); };
    document.addEventListener('visibilitychange', visible);
    return () => { off(); clearInterval(tick); clearInterval(safety); document.removeEventListener('visibilitychange', visible); };
  }, [key, fallbackMs]);
}
