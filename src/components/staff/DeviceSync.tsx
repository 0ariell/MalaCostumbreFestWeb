import { useEffect, useState } from 'react';
import { reportDevice, type DeviceArea } from '@/lib/data/supabase/eventDevices';
import { toast } from '@/components/ui/toast';
import { deviceStatus } from '@/lib/door/deviceStatus';

function getDevice() {
  const generated = crypto.randomUUID();
  try {
    const stored = localStorage.getItem('mc-bar-device');
    if (stored) return stored;
    localStorage.setItem('mc-bar-device', generated);
  } catch { /* Se identifica por sesión si falta almacenamiento. */ }
  return generated;
}

export function DeviceSync({ area, station, device, pending, online, operator, listAt }: {
  area: DeviceArea; station: string; device?: string; pending: number; online: boolean; operator?: string;
  /** Cuándo se bajó la lista de la puerta (ms), para el tablero de la noche. */
  listAt?: number;
}) {
  const [id] = useState(() => device ?? getDevice());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!online || !operator || !station) return;
    // Cada reporte lleva batería, señal y lista (F7.3); si leerlas falla, se reporta igual sin ellas.
    const report = () => { void deviceStatus(listAt).catch(() => undefined)
      .then((status) => reportDevice(area, station, id, pending, false, status)).catch(() => undefined); };
    const start = window.setTimeout(report, 800);
    const heartbeat = window.setInterval(report, 60_000);
    return () => { window.clearTimeout(start); window.clearInterval(heartbeat); };
  }, [area, station, id, pending, online, operator, listAt]);

  if (!operator || !station) return null;
  return <button type="button" className="min-h-11 w-full px-3 text-left disabled:opacity-50" disabled={!online || pending > 0 || busy} onClick={async () => {
    setBusy(true);
    try {
      await reportDevice(area, station, id, 0, true, await deviceStatus(listAt).catch(() => undefined));
      toast('Confirmaste el estado de la cola al equipo.', 'ok');
    } catch { toast('No se pudo confirmar. Revisá la conexión.', 'bad'); }
    finally { setBusy(false); }
  }}>Confirmar cola al día</button>;
}
