import type { DayPoint } from '@/lib/domain/reports';

/** Barras apiladas online/efectivo por día. SVG a escala, sin librerías. */
export function SalesChart({ data }: { data: DayPoint[] }) {
  if (!data.length) return null;
  const W = 760, H = 240, L = 34, B = 26, T = 14;
  const max = Math.max(10, ...data.map((d) => d.online + d.cash));
  const top = Math.ceil(max / 10) * 10;
  const cw = (W - L - 6) / data.length;
  const y = (v: number) => H - B - (v / top) * (H - B - T);
  const label = (iso: string) => { const [, m, d] = iso.split('-'); return `${Number(d)}/${Number(m)}`; };
  const every = Math.max(1, Math.ceil(data.length / 8));
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-sm bg-violet" />Online</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-sm bg-warn" />Efectivo (públicas)</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Entradas vendidas por día">
        {[0, top / 2, top].map((t) => (
          <g key={t}>
            <line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="rgb(196 181 253 / .12)" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6e6585" fontFamily="JetBrains Mono, monospace">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = L + i * cw + 3, w = Math.max(2, cw - 6);
          const yo = y(d.online), yc = y(d.online + d.cash);
          const last = i === data.length - 1;
          return (
            <g key={d.date}>
              <title>{`${label(d.date)}: ${d.online} online · ${d.cash} efectivo`}</title>
              {d.online > 0 && <rect x={x} y={yo} width={w} height={H - B - yo} rx="3" fill="#8b5cf6" />}
              {d.cash > 0 && <rect x={x} y={yc} width={w} height={Math.max(0, yo - yc - 1)} rx="3" fill="#f5b544" />}
              {(i % every === 0 || last) && (
                <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={last ? '#ede9fe' : '#a39bb8'} fontFamily="JetBrains Mono, monospace">
                  {last ? 'hoy' : label(d.date)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
