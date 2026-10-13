import { useEffect, useSyncExternalStore } from 'react';
import { remoteStore } from '@/lib/data/supabase/store';
export default function DataStatus() {
  const state = useSyncExternalStore(remoteStore.subscribe, remoteStore.status, remoteStore.status);
  useEffect(() => { void remoteStore.refresh(); }, []);
  if (!state.error) return null;
  return <div role="status" className="border-b border-line bg-surface p-3 text-center text-sm">{state.error} <button className="underline" onClick={() => void remoteStore.refresh(true)}>Reintentar</button></div>;
}
