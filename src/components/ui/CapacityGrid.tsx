/**
 * La grilla de 400 (docs/02-diseno.md §2.4): una casilla por persona del aforo.
 * Los segmentos se pintan en orden; lo que sobra queda como lugar libre.
 */
export interface Segment { label: string; count: number; color: string; hollow?: boolean }

export function CapacityGrid({ total, segments, columns = 40, caption }: { total: number; segments: Segment[]; columns?: number; caption?: string }) {
  const rows = Math.ceil(total / columns);
  const cell = 10, gap = 3, W = columns * (cell + gap) - gap, H = rows * (cell + gap) - gap;
  const fills: { color: string; hollow?: boolean }[] = [];
  for (const s of segments) for (let i = 0; i < s.count && fills.length < total; i++) fills.push(s);
  const used = segments.reduce((a, s) => a + s.count, 0);
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={caption ?? `${used} de ${total} lugares`}>
        {Array.from({ length: total }, (_, i) => {
          const x = (i % columns) * (cell + gap), y = Math.floor(i / columns) * (cell + gap);
          const f = fills[i];
          return f && !f.hollow
            ? <rect key={i} x={x} y={y} width={cell} height={cell} rx="1.5" fill={f.color} />
            : <rect key={i} x={x + 0.5} y={y + 0.5} width={cell - 1} height={cell - 1} rx="1.5" fill="none" stroke={f ? f.color : 'rgb(214 204 255 / .16)'} />;
        })}
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-muted">
        {segments.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-2">
            <svg width="10" height="10" aria-hidden><rect x={s.hollow ? 0.5 : 0} y={s.hollow ? 0.5 : 0} width={s.hollow ? 9 : 10} height={s.hollow ? 9 : 10} rx="1.5" fill={s.hollow ? 'none' : s.color} stroke={s.hollow ? s.color : 'none'} /></svg>
            {s.label} <b className="num font-semibold text-ink">{s.count}</b>
          </span>
        ))}
        <span className="inline-flex items-center gap-2">
          <svg width="10" height="10" aria-hidden><rect x="0.5" y="0.5" width="9" height="9" rx="1.5" fill="none" stroke="rgb(214 204 255 / .3)" /></svg>
          Libres <b className="num font-semibold text-ink">{Math.max(0, total - used)}</b>
        </span>
      </figcaption>
    </figure>
  );
}
