import { useEffect, useSyncExternalStore } from 'react';
import { remoteStore } from '@/lib/data/supabase/store';

/** Solo aparece si de verdad falló la carga (sin conexión, base caída). Un evento en borrador no es un error. */
export default function DataStatus() {
  const state = useSyncExternalStore(remoteStore.subscribe, remoteStore.status, remoteStore.status);
  useEffect(() => { void remoteStore.refresh(); }, []);
  if (!state.error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-warn/30 bg-surface px-4 py-2.5 text-center text-sm">
      <span>{state.error}</span>
      <button className="min-h-9 cursor-pointer font-semibold underline" onClick={() => void remoteStore.refresh(true)}>Reintentar</button>
    </div>
  );
}
