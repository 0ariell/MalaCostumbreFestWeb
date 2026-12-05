import { activeEventId } from '@/config/supabase';
import { rpc } from '@/lib/data/client';

export type DeviceArea = 'puerta' | 'barra';
export interface EventDevice {
  device: string;
  area: DeviceArea;
  station: string;
  operator_name: string;
  pending: number;
  seen_at: string;
  confirmed_at: string | null;
}

async function call(name: string, args: Record<string, unknown>): Promise<unknown> {
  const r = await rpc(name, { p_event: activeEventId, ...args }, { timeoutMs: 5000 });
  if (!r.ok) throw new Error(r.code === 'PGRST301' ? 'Sesión vencida' : 'No pudimos registrar el estado del dispositivo');
  return r.value;
}
export async function reportDevice(area: DeviceArea, station: string, device: string, pending: number, confirm: boolean) {
  await call('report_event_device', { p_area: area, p_station: station, p_device: device, p_pending: pending, p_confirm: confirm });
}
export async function listEventDevices(): Promise<EventDevice[]> {
  const rows = await call('owner_event_devices', {});
  if (!Array.isArray(rows)) throw new Error('No pudimos consultar los dispositivos');
  return rows;
}
