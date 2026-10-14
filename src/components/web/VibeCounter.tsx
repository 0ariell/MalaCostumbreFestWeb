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

export default function VibeCounter({ big = false }: { big?: boolean }) {
  const [v, setV] = useState<{ cornudo: number; infiel: number } | null>(null);
  useEffect(() => {
    let stop = false;
    const tick = async () => { const r = await fetchCounts(); if (!stop && r) setV(r); };
    void tick();
    const id = setInterval(tick, 60_000);
    return () => { stop = true; clearInterval(id); };
  }, []);
  const total = v ? v.cornudo + v.infiel : 0;
  const pct = (n: number) => (total ? Math.round((n * 100) / total) : 50);
  const cell = (emoji: string, n: number | undefined, label: string) => (
    <div className="flex flex-col items-center">
      <span aria-hidden className={big ? 'text-[64px] leading-none' : 'text-3xl'}>{emoji}</span>
      <span className={`num font-extrabold [font-stretch:115%] ${big ? 'text-[clamp(56px,16vw,120px)] leading-none' : 'text-3xl'}`}>{n ?? '—'}</span>
      <span className={`condensed text-lilac ${big ? 'text-3xl' : 'text-lg'}`}>{label}</span>
    </div>
  );
  return (
    <div className={big ? 'flex flex-col items-center gap-8' : 'card flex flex-col items-center gap-3 p-5'} aria-live="polite">
      <p className={`display ${big ? 'text-[clamp(28px,7vw,56px)]' : 'text-xl'} text-center`}>La previa va así</p>
      <div className="grid w-full max-w-md grid-cols-2 gap-4">
        {cell('🦌', v?.cornudo, 'cornudos')}
        {cell('😈', v?.infiel, 'infieles')}
      </div>
      <div className="flex h-3 w-full max-w-md overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <span className="bg-chrome transition-[width] duration-700" style={{ width: `${pct(v?.cornudo ?? 0)}%` }} />
        <span className="bg-violet transition-[width] duration-700" style={{ width: `${100 - pct(v?.cornudo ?? 0)}%` }} />
      </div>
      {!big && <p className="text-center text-[13px] text-muted">Lo elegís al comprar tu entrada. ¿De qué lado estás?</p>}
    </div>
  );
}
