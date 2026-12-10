/**
 * Tablero de celulares de la noche (F7.3): de lo último que reportó cada celular de puerta o barra, qué tan bien está.
 * El celular reporta cada minuto mientras tiene señal y la pantalla de puerta o barra abierta.
 */
import type { EventDevice } from '@/lib/data/supabase/eventDevices';

export type DeviceTone = 'ok' | 'warn' | 'bad' | 'neutral';
export interface DeviceHealth {
  /** conectado: reportó hace poco; callado: hace un rato (sin señal, pantalla apagada o cerrado); viejo: de otro día. */
  state: 'conectado' | 'callado' | 'viejo';
  tone: DeviceTone;
  /** Color del chip: solo conexión y lo que falta subir (la batería o la lista van como aviso aparte). */
  pillTone: DeviceTone;
  /** Una línea: lo más importante. */
  headline: string;
  /** Problemas para mirar, de más a menos grave. */
  issues: { tone: 'warn' | 'bad'; text: string }[];
  minutesSilent: number;
}

/** Reporta cada 60 s: más de 2,5 min sin noticias ya es raro. */
export const SILENT_AFTER_MIN = 2.5;
/** Un celular que no reporta hace 12 h es de otra noche: va abajo, aparte. */
export const OLD_AFTER_MIN = 12 * 60;
const LOW_BATTERY = 20;
const CRITICAL_BATTERY = 10;
/** La lista de la puerta se baja al empezar; más de 6 h sin actualizar puede no tener las ventas de último momento. */
const LIST_STALE_MIN = 6 * 60;

const minutesSince = (iso: string | null | undefined, now: number) => iso ? Math.max(0, (now - Date.parse(iso)) / 60_000) : Infinity;

export function ago(min: number): string {
  if (!Number.isFinite(min)) return 'nunca';
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${Math.floor(min)} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `hace ${h} h${Math.floor(min % 60) && h < 6 ? ` ${Math.floor(min % 60)} min` : ''}`;
  return `hace ${Math.floor(h / 24)} días`;
}

const NET_LABEL: Record<string, string> = { wifi: 'Wi-Fi', ethernet: 'Cable', '4g': '4G', '3g': '3G', '2g': '2G', 'slow-2g': 'Muy lenta' };
export const netName = (net: string | null | undefined) => net ? NET_LABEL[net] ?? net.toUpperCase() : null;

export function deviceHealth(d: EventDevice, now: number): DeviceHealth {
  const silent = minutesSince(d.seen_at, now);
  const state: DeviceHealth['state'] = silent >= OLD_AFTER_MIN ? 'viejo' : silent >= SILENT_AFTER_MIN ? 'callado' : 'conectado';
  const issues: DeviceHealth['issues'] = [];
  const pending = d.pending > 0;
  if (pending && state !== 'conectado') issues.push({ tone: 'bad', text: `${d.pending} sin subir, guardados en el celular` });
  // Con señal y pendientes más de 5 min: el servidor los está rechazando (permiso sacado, error), no es falta de señal.
  else if (pending && minutesSince(d.synced_at, now) >= 5) issues.push({ tone: 'bad', text: `${d.pending} sin subir: todo subido por última vez ${ago(minutesSince(d.synced_at, now))}` });
  else if (pending) issues.push({ tone: 'warn', text: `${d.pending} subiendo` });
  if (state === 'conectado' && d.battery != null && !d.charging) {
    if (d.battery <= CRITICAL_BATTERY) issues.push({ tone: 'bad', text: `Batería ${d.battery} %: enchufalo ya` });
    else if (d.battery <= LOW_BATTERY) issues.push({ tone: 'warn', text: `Batería ${d.battery} %` });
  }
  if (state === 'conectado' && d.net === 'slow-2g') issues.push({ tone: 'warn', text: 'Señal muy lenta' });
  if (d.area === 'puerta' && state === 'conectado') {
    const list = minutesSince(d.list_at, now);
    if (Number.isFinite(list) && list >= LIST_STALE_MIN) issues.push({ tone: 'warn', text: `Lista bajada ${ago(list)}` });
  }
  issues.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'bad' ? -1 : 1));

  const tone: DeviceTone = issues.some((i) => i.tone === 'bad') ? 'bad'
    : issues.length || state === 'callado' ? 'warn'
    : state === 'viejo' ? 'neutral' : 'ok';
  const headline = state === 'conectado' ? (pending ? 'Conectado, con operaciones por subir' : 'Conectado, todo subido')
    : state === 'callado' ? `Sin noticias ${ago(silent)}` : `Último reporte ${ago(silent)}`;
  const pillTone: DeviceTone = state === 'viejo' ? 'neutral'
    : pending ? (issues[0]?.tone === 'bad' ? 'bad' : 'warn') : state === 'callado' ? 'warn' : 'ok';
  return { state, tone, pillTone, headline, issues, minutesSilent: silent };
}

export interface DeviceBoardSummary { active: number; silent: number; pending: number; lowBattery: number; problems: number }

/** Números de arriba del tablero: solo los celulares de esta noche (no los viejos). */
export function boardSummary(devices: EventDevice[], now: number): DeviceBoardSummary {
  let active = 0, silent = 0, pending = 0, lowBattery = 0, problems = 0;
  for (const d of devices) {
    const h = deviceHealth(d, now);
    if (h.state === 'viejo') continue;
    if (h.state === 'conectado') active++; else silent++;
    pending += d.pending;
    if (h.state === 'conectado' && d.battery != null && !d.charging && d.battery <= LOW_BATTERY) lowBattery++;
    if (h.tone === 'bad') problems++;
  }
  return { active, silent, pending, lowBattery, problems };
}

/** Orden del tablero: primero lo que tiene problemas, después callados, después bien; los viejos al final. */
export function sortDevices(devices: EventDevice[], now: number): EventDevice[] {
  const rank = (d: EventDevice) => { const h = deviceHealth(d, now); return h.state === 'viejo' ? 4 : h.tone === 'bad' ? 0 : h.tone === 'warn' ? 1 : 2; };
  return [...devices].sort((a, b) => rank(a) - rank(b) || a.area.localeCompare(b.area) || a.station.localeCompare(b.station, 'es'));
}
