import { useEffect, useState } from 'react';
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';

/**
 * Contador público "¿cornudos o infieles?" (plan 14 · §5): solo totales, nunca quién.
 * Un GET simple (sin cabeceras propias, sin preflight) y se actualiza cada minuto.
 */
export async function fetchCounts(): Promise<{ cornudo: number; infiel: number } | null> {
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/vibe_counts?p_event=${activeEventId}&apikey=${encodeURIComponent(supabaseKey)}`, { signal: AbortSignal.timeout(8000) });
    const d = await res.json();
    return res.ok ? { cornudo: Number(d?.cornudo ?? 0), infiel: Number(d?.infiel ?? 0) } : null;
  } catch { return null; }
}

export default function VibeCounter() {
  const [v, setV] = useState<{ cornudo: number; infiel: number } | null>(null);
  useEffect(() => {
    let stop = false;
    const tick = async () => { const r = await fetchCounts(); if (!stop && r) setV(r); };
    void tick();
    const id = setInterval(tick, 60_000);
    return () => { stop = true; clearInterval(id); };
  }, []);
  return <VibeBars v={v} />;
}

/** Barras del contador (también en /cornudos). */
export function VibeBars({ v }: { v: { cornudo: number; infiel: number } | null }) {
  const total = v ? v.cornudo + v.infiel : 0;
  const pc = total ? Math.round(((v?.cornudo ?? 0) * 100) / total) : 50;
  const bar = (label: string, n: number | undefined, p: number) => (
    <div className="relative overflow-hidden rounded-[14px] bg-white/[.07]">
      <span aria-hidden className="absolute inset-y-0 left-0 bg-white" style={{ width: `${v ? p : 0}%`, transition: 'width .8s cubic-bezier(.2,.8,.2,1)' }} />
      <span className="relative flex items-center justify-between px-4 py-4 mix-blend-difference">
        <span className="flyer text-[30px] text-white">{label}</span>
        <span className="num text-[20px] font-extrabold text-white">{v ? `${p}%` : '—'}<span className="ml-2 text-[14px] font-medium">{n ?? ''}</span></span>
      </span>
    </div>
  );
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      {bar('Cornudos', v?.cornudo, pc)}
      {bar('Infieles', v?.infiel, 100 - pc)}
    </div>
  );
}
