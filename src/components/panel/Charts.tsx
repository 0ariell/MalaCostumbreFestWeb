import { useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { BUCKET_NOUN, bucketLabel, bucketRange, type Bucket } from '@/lib/domain/insights';

/**
 * Gráficos del panel, sin biblioteca: columnas en el tiempo y barras de ranking.
 * Reglas (skill dataviz): barras finas (≤ 24 px) con la punta redondeada y la base recta, 2 px de aire entre partes,
 * grilla tenue, texto siempre en los colores de texto (nunca del color de la serie), leyenda con 2 series o más,
 * detalle al pasar el dedo o con las flechas del teclado, y la misma información en una tabla para lectores de pantalla.
 */
export interface Series { label: string; className: string }
export interface Point { t: string; values: number[] }

/** Tope "redondo" para el eje: 0 · mitad · tope. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * p >= v)!;
  return m * p;
}

export function TimeChart({ points, series, bucket, format, axis = format, label, empty, height = 176 }: {
  points: Point[]; series: Series[]; bucket: Bucket; format: (v: number) => string; axis?: (v: number) => string; label: string; empty?: ReactNode; height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const totals = points.map((p) => p.values.reduce((a, b) => a + b, 0));
  const max = niceMax(Math.max(0, ...totals));
  const n = points.length;
  const every = Math.max(1, Math.ceil(n / 6));
  const hasData = totals.some((v) => v > 0);

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * n);
    setActive(Math.min(n - 1, Math.max(0, i)));
  };
  const keys = (e: KeyboardEvent) => {
    if (!n) return;
    const map: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    if (e.key in map) { e.preventDefault(); setActive((a) => Math.min(n - 1, Math.max(0, (a ?? (map[e.key] > 0 ? -1 : n)) + map[e.key]))); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(n - 1); }
    else if (e.key === 'Escape') setActive(null);
  };

  if (!n || !hasData) return <div className="grid place-items-center rounded-[var(--radius-ctl)] bg-surface-2/60 px-4 text-center text-[15px] text-muted" style={{ height }}>{empty ?? 'Todavía no hay datos en este período.'}</div>;

  const tip = active == null ? null : points[active];
  const left = active == null ? 0 : ((active + 0.5) / n) * 100;

  return (
    <div className="chart">
      {series.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted" aria-hidden>
          {series.map((s) => <li key={s.label} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-[3px] ${s.className}`} />{s.label}</li>)}
        </ul>
      )}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        {/* Eje: tres marcas (0, mitad, tope). */}
        <div className="num relative text-right text-[12px] text-faint" style={{ height }} aria-hidden>
          {/* Reserva el ancho del número más largo (las marcas van posicionadas y no ocupan lugar). */}
          <span className="invisible block h-0 overflow-hidden whitespace-nowrap">{axis(max)}</span>
          {[1, 0.5, 0].map((f) => <span key={f} className="absolute right-0 -translate-y-1/2 leading-none whitespace-nowrap" style={{ top: `${(1 - f) * 100}%` }}>{axis(max * f)}</span>)}
        </div>
        <div
          role="group" tabIndex={0} aria-label={`${label}. Usá las flechas para recorrer ${BUCKET_NOUN[bucket]}.`} aria-describedby={tableId}
          className="relative cursor-crosshair touch-pan-y rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-chrome/60"
          style={{ height }} onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setActive(null); }} onKeyDown={keys} onBlur={() => setActive(null)}
        >
          {[0, 0.5, 1].map((f) => <span key={f} aria-hidden className={`absolute inset-x-0 h-px ${f === 0 ? 'bg-line-strong' : 'bg-line'}`} style={{ top: `${(1 - f) * 100}%` }} />)}
          <div className="absolute inset-0 flex items-end" aria-hidden>
            {points.map((p, i) => (
              <div key={p.t} className={`flex h-full min-w-0 flex-1 items-end justify-center px-[1px] transition-opacity duration-150 ${active != null && active !== i ? 'opacity-45' : ''}`}>
                <div className="flex w-full max-w-6 flex-col-reverse gap-[2px]" style={{ height: `${(totals[i] / max) * 100}%` }}>
                  {p.values.map((v, k) => v > 0 && (
                    <span key={k} className={`block w-full min-h-[2px] ${series[k].className} ${p.values.slice(k + 1).every((x) => !x) ? 'rounded-t-[4px]' : ''}`} style={{ flexGrow: v, flexBasis: 0 }} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          {active != null && <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-line-strong" style={{ left: `${left}%` }} />}
          {tip && (
            <div role="status" className={`pointer-events-none absolute top-1 z-10 w-max max-w-[min(240px,70%)] rounded-[var(--radius-ctl)] border border-line-strong bg-surface-3 px-3 py-2 text-[13px] shadow-[var(--shadow-float)] ${left > 50 ? '-translate-x-[calc(100%+10px)]' : 'translate-x-[10px]'}`}
              style={{ left: `${left}%` }}>
              <p className="font-semibold text-ink">{bucketRange(tip.t, bucket)}</p>
              {series.map((s, k) => (
                <p key={s.label} className="mt-0.5 flex items-center gap-1.5 text-muted"><span aria-hidden className={`size-2 rounded-[2px] ${s.className}`} />{s.label}: <b className="num font-semibold text-ink">{format(tip.values[k])}</b></p>
              ))}
            </div>
          )}
        </div>
        <span />
        <div className="relative mt-1.5 h-4 text-[12px] text-faint" aria-hidden>
          {points.map((p, i) => i % every === 0 && (
            <span key={p.t} className="num absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / n) * 100}%` }}>{bucketLabel(p.t, bucket)}</span>
          ))}
        </div>
      </div>
      <table id={tableId} className="sr-only">
        <caption>{label}</caption>
        <thead><tr><th scope="col">Horario</th>{series.map((s) => <th key={s.label} scope="col">{s.label}</th>)}</tr></thead>
        <tbody>{points.filter((_, i) => totals[i] > 0).map((p) => <tr key={p.t}><th scope="row">{bucketRange(p.t, bucket)}</th>{p.values.map((v, k) => <td key={k}>{format(v)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export interface RankRow { key: string; label: ReactNode; value: number; display: string; sub?: ReactNode; className?: string }

/** Ranking con barras horizontales: nombre y número arriba, barra fina abajo. Muestra los primeros y "Ver todos". */
export function RankBars({ rows, limit = 6, max, empty = 'Sin datos en este período.', label, wide }: { rows: RankRow[]; limit?: number; max?: number; empty?: ReactNode; label: string; wide?: boolean }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="py-3 text-[15px] text-muted">{empty}</p>;
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <>
      <ul className={wide ? 'grid gap-x-8 gap-y-3.5 lg:grid-cols-2' : 'flex flex-col gap-3.5'} aria-label={label}>
        {shown.map((r) => (
          <li key={r.key}>
            <div className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 truncate font-medium text-ink">{r.label}</span>
              <span className="num shrink-0 font-semibold tabular-nums">{r.display}</span>
            </div>
            {r.sub && <div className="text-[13px] text-muted">{r.sub}</div>}
            <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
              <div className={`h-full rounded-full ${r.className ?? 'bg-chart'}`} style={{ width: `${Math.max(r.value > 0 ? 2 : 0, Math.min(100, (r.value / top) * 100))}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {rows.length > limit && (
        <button type="button" onClick={() => setAll(!all)} className="mt-3 min-h-10 cursor-pointer text-[14px] font-medium text-muted underline underline-offset-4 hover:text-ink">
          {all ? 'Ver menos' : `Ver todos (${rows.length})`}
        </button>
      )}
    </>
  );
}

/** Botones de período (chips): todo a la vista, un toque para cambiar. */
export function Segmented<T extends string>({ value, options, onChange, label, disabled, wrap = false }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; disabled?: boolean; wrap?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={`-mx-1 flex gap-1.5 px-1 pb-1 ${wrap ? 'flex-wrap' : 'overflow-x-auto [scrollbar-width:none]'}`}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} disabled={disabled} onClick={() => onChange(o.id)}
          className={`min-h-10 shrink-0 cursor-pointer rounded-full border px-4 text-[14px] font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${value === o.id ? 'border-transparent bg-chrome text-on-chrome' : 'border-line-strong text-muted hover:border-chrome/50 hover:text-ink'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
