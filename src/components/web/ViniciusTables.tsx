import type { KeyboardEvent } from 'react';
import type { MapTable, TableState } from './venueKeys';

/**
 * Plano de Vinicius con las mesas vivas, arriba de la lista del VIP.
 * Encima del plano original (757 × 1600) va una capa con el estado de cada mesa: libre (brilla y se toca para
 * reservarla), elegida (blanca, con tilde) o vendida (apagada). Se muestra recortado a la zona de mesas y pista.
 * Las mesas se cruzan por nombre ("MESA 4" = la 4 del plano), igual que el mapa de Sucht.
 */
const SPOTS: { key: string; n: string; x: number; y: number }[] = [
  { key: 'MESA 1', n: '1', x: 93, y: 528 },
  { key: 'MESA 2', n: '2', x: 92, y: 630 },
  { key: 'MESA 3', n: '3', x: 92, y: 722 },
  { key: 'MESA 4', n: '4', x: 92, y: 820 },
  { key: 'MESA 5', n: '5', x: 92, y: 910 },
  { key: 'MESA 6', n: '6', x: 208, y: 636 },
  { key: 'MESA 7', n: '7', x: 208, y: 832 },
];
/** El plano entero, sin recortar. */
const VIEW = { x: 0, y: 0, w: 757, h: 1600 };

export function ViniciusTables({ tables, onPick }: { tables: Record<string, MapTable>; onPick?: (key: string) => void }) {
  const known = SPOTS.filter((s) => tables[s.key]);
  if (!known.length) return null;
  const free = known.filter((s) => tables[s.key].state === 'libre' || tables[s.key].state === 'elegida').length;
  return (
    <figure className="mt-6 mb-2">
      <p className="flyer mb-3 px-1 text-[20px] text-white">Mapa de mesas</p>
      <div className="relative overflow-hidden rounded-[18px] border border-white/15 bg-black">
        <svg viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} role="group" aria-label={`Plano de Vinicius: ${free === 1 ? 'queda 1 mesa libre' : `quedan ${free} mesas libres`}. Tocá una mesa libre para reservarla.`} className="block h-auto w-full select-none">
          <image href="/brand/mapa-vinicius.jpg" x="0" y="0" width="757" height="1600" preserveAspectRatio="none" />
          {SPOTS.map((s) => {
            const info = tables[s.key];
            if (!info) return null;
            const state: TableState = info.state;
            const can = !!onPick && (state === 'libre' || state === 'elegida');
            const act = () => can && onPick!(s.key);
            return (
              <g
                key={s.key}
                role={can ? 'button' : 'img'}
                tabIndex={can ? 0 : undefined}
                aria-pressed={can ? state === 'elegida' : undefined}
                aria-label={`Mesa ${s.n}, ${info.label}`}
                onClick={act}
                onKeyDown={(e: KeyboardEvent) => { if (can && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(); } }}
                className={`outline-none [&:focus-visible>.ring]:stroke-white [&:focus-visible>.ring]:[stroke-width:6] ${can ? 'cursor-pointer' : ''}`}
              >
                {/* Zona para tocar más grande que la mesa dibujada. */}
                <rect x={s.x - 50} y={s.y - 46} width={100} height={92} fill="transparent" />
                {state === 'vendida' && <>
                  <rect x={s.x - 42} y={s.y - 40} width={84} height={80} rx={12} fill="#000" fillOpacity={0.72} />
                  <text x={s.x} y={s.y + 7} textAnchor="middle" fontSize="19" className="flyer" fill="#fff" fillOpacity={0.6}>VENDIDA</text>
                </>}
                {state === 'libre' && <rect x={s.x - 40} y={s.y - 38} width={80} height={76} rx={12} fill="none" stroke="#fff" strokeWidth={3} className="ring motion-safe:animate-pulse" />}
                {state === 'elegida' && <>
                  <rect x={s.x - 40} y={s.y - 38} width={80} height={76} rx={12} fill="#fff" stroke="#fff" strokeWidth={3} className="ring" />
                  <text x={s.x} y={s.y + 14} textAnchor="middle" fontSize="40" className="flyer" fill="#000">{s.n}</text>
                  <circle cx={s.x + 38} cy={s.y - 36} r={15} fill="#000" stroke="#fff" strokeWidth={3} />
                  <path d={`M${s.x + 31} ${s.y - 36} l5 5 l9 -10`} fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
                </>}
                {state === 'cerrada' && <rect x={s.x - 42} y={s.y - 40} width={84} height={80} rx={12} fill="#000" fillOpacity={0.55} />}
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-white/75">
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 shrink-0 rounded-[4px] border-2 border-white" />Libre</span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 shrink-0 rounded-[4px] bg-white" />Elegida</span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 shrink-0 rounded-[4px] bg-white/20" />Vendida</span>
        {onPick && free > 0 && <span className="w-full text-white/60">Tocá una mesa libre para reservarla.</span>}
      </figcaption>
    </figure>
  );
}
