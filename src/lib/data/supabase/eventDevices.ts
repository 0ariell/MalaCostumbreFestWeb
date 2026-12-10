import { activeEventId } from '@/config/supabase';
import { rpc } from '@/lib/data/client';
import type { DeviceStatus } from '@/lib/door/deviceStatus';

export type DeviceArea = 'puerta' | 'barra';
export interface EventDevice {
  device: string;
  area: DeviceArea;
  station: string;
  operator_name: string;
  pending: number;
  seen_at: string;
  confirmed_at: string | null;
  /** F7.3: lo que el celular informó (vacío si el navegador no lo da o es una versión vieja de la web). */
  battery?: number | null;
  charging?: boolean | null;
  net?: string | null;
  /** Última vez que reportó con todo subido. */
  synced_at?: string | null;
  /** Cuándo bajó la lista de la puerta. */
  list_at?: string | null;
}

async function call(name: string, args: Record<string, unknown>, failed: string): Promise<unknown> {
  const r = await rpc(name, { p_event: activeEventId, ...args }, { timeoutMs: 5000 });
  if (!r.ok) throw new Error(r.code === 'PGRST301' ? 'Tu sesión venció: volvé a entrar.' : failed);
  return r.value;
}
export async function reportDevice(area: DeviceArea, station: string, device: string, pending: number, confirm: boolean, status?: DeviceStatus) {
  await call('report_event_device', { p_area: area, p_station: station, p_device: device, p_pending: pending, p_confirm: confirm, ...(status ? { p_status: status } : {}) }, 'No pudimos registrar el estado del celular.');
}
export async function listEventDevices(): Promise<EventDevice[]> {
  const rows = await call('owner_event_devices', {}, 'Revisá la conexión y probá de nuevo.');
  if (!Array.isArray(rows)) throw new Error('Revisá la conexión y probá de nuevo.');
  return rows;
}
