import { useCallback, useEffect, useState } from 'react';
import { sales, type PromoterTraffic } from '@/lib/data/supabase/sales';
import { ago } from '@/lib/domain/devices';
import { ListBox, SectionLabel } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/DataState';

const FIRST = 8;
const since = (iso: string | null) => (iso ? ago((Date.now() - Date.parse(iso)) / 60_000) : 'nunca');

/** Quién está moviendo la fiesta y a quién hay que escribirle: visitas por su link, compras y última vez que entró. */
export function Movimiento() {
  const [rows, setRows] = useState<PromoterTraffic[] | null>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const load = useCallback(async () => {
    const r = await sales.promoterTraffic();
    if (r.ok) { setRows(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error && !rows) return <ErrorState title="No pudimos cargar las visitas de cada pública." message={error} retry={() => void load()} />;
  if (rows && !rows.length) return null;
  const quiet = rows?.filter((r) => !r.visitors).length ?? 0;
  const shown = all ? rows ?? [] : (rows ?? []).slice(0, FIRST);
  return (
    <section aria-labelledby="mov">
      <SectionLabel id="mov">Quién está compartiendo</SectionLabel>
      {!rows ? <Skeleton className="h-40 rounded-[var(--radius-box)]" /> : <>
        <p className="mb-3 text-[15px]">
          {quiet === 0 ? 'Todas trajeron al menos una visita con su link.' : quiet === rows.length ? 'Todavía nadie trajo visitas con su link.'
            : <><b className="num">{quiet}</b> de <span className="num">{rows.length}</span> todavía no {quiet === 1 ? 'trajo' : 'trajeron'} ninguna visita. Van primero: son a las que conviene escribirles.</>}
        </p>
        <ListBox>
          <ul>
            {shown.map((r) => (
              <li key={r.promoterId} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-line py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_11rem]">
                <b className="truncate">{r.name}</b>
                <span className={`num text-right text-[15px] ${r.visitors ? 'font-semibold' : 'text-muted'}`}>{r.visitors} {r.visitors === 1 ? 'visita' : 'visitas'}</span>
                <span className="num text-[13px] text-muted sm:text-right sm:text-[15px]">{r.orders} {r.orders === 1 ? 'compra' : 'compras'}</span>
                <span className="text-right text-[13px] text-muted">{r.lastSeen ? `Entró ${since(r.lastSeen)}` : 'Nunca entró'}</span>
              </li>
            ))}
          </ul>
        </ListBox>
        {rows.length > FIRST && <Button size="sm" className="mt-3" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver las ${rows.length}`}</Button>}
        <p className="mt-2 text-[13px] text-muted">Una visita es una persona distinta que abrió su link en esta fecha, en los últimos 90 días. Las compras son las pagadas.</p>
      </>}
    </section>
  );
}
