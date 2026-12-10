import { useCallback, useEffect, useState } from 'react';
import { listEventDevices, type EventDevice } from '@/lib/data/supabase/eventDevices';

/**
 * Celulares de puerta y barra de la fecha (F7.3), pedidos cada `everyMs` mientras la pestaña está a la vista.
 * `now` avanza con cada pedido para que "hace X min" se recalcule aunque no cambie nada.
 */
export function useEventDevices(everyMs = 15_000) {
  const [devices, setDevices] = useState<EventDevice[] | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(async () => {
    try { setDevices(await listEventDevices()); setError(''); }
    catch (e) { setError((e as Error).message || 'Revisá la conexión y probá de nuevo.'); }
    finally { setNow(Date.now()); }
  }, []);
  useEffect(() => {
    void load();
    const tick = () => { if (document.visibilityState === 'visible') void load(); };
    const id = window.setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [load, everyMs]);
  return { devices, error, now, reload: load };
}
