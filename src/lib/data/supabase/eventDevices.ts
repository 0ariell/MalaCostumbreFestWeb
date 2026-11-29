import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';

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

async function call(name: string, args: Record<string, unknown>) {
  const token = await auth.accessToken();
  if (!token) throw new Error('Sesión vencida');
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_event: activeEventId, ...args }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('No pudimos registrar el estado del dispositivo');
  return response;
}
export async function reportDevice(area: DeviceArea, station: string, device: string, pending: number, confirm: boolean) {
  await call('report_event_device', { p_area: area, p_station: station, p_device: device, p_pending: pending, p_confirm: confirm });
}
export async function listEventDevices(): Promise<EventDevice[]> {
  const rows = await (await call('owner_event_devices', {})).json();
  if (!Array.isArray(rows)) throw new Error('No pudimos consultar los dispositivos');
  return rows;
}
