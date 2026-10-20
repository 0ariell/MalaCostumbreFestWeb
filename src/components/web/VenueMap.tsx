import type { KeyboardEvent } from 'react';

/**
 * Mapa de Sucht dibujado en neón (el plano que mandó la organización, rehecho en SVG con los colores de la web).
 * Las mesas salen por nombre: si la mesa existe en el catálogo, se puede tocar para reservarla.
 * Vendida: el neón de esa mesa se apaga. Todas vendidas: se apaga el mapa y en la pista se prende "Sold out".
 */
export type TableState = 'libre' | 'elegida' | 'vendida' | 'cerrada';
export interface MapTable { state: TableState; label: string }

/** Posición de cada mesa en el plano (coordenadas del dibujo original, 1024 × 1536). */
const TABLES: { key: string; n: string; x: number; y: number; w: number; h: number }[] = [
  { key: 'LA MALA', n: '', x: 270, y: 276, w: 450, h: 132 },
  { key: 'RAKATA', n: '01', x: 772, y: 280, w: 78, h: 82 },
  { key: 'GASOLINA', n: '02', x: 862, y: 280, w: 84, h: 82 },
  { key: 'SAFAERA', n: '03', x: 868, y: 1150, w: 84, h: 84 },
  { key: 'PERREO', n: '04', x: 718, y: 1150, w: 86, h: 84 },
  { key: 'ROMPE', n: '05', x: 716, y: 950, w: 88, h: 88 },
  { key: 'REPLAY', n: '06', x: 716, y: 788, w: 88, h: 88 },
];
export const MAP_TABLES = TABLES.map((t) => t.key);
export const tableKey = (name: string) => name.trim().toUpperCase();

const WALLS = [
  'M60 250 H972 V1366 H60 Z',
  'M66 256 H246 V548 H176', 'M66 548 H118',
  'M262 256 V414 H728 V256',
  'M742 256 V455 H850 V490 H898',
  'M822 490 V728', 'M685 730 H885',
  'M685 730 V1056', 'M690 926 H855 V995',
  'M685 1095 V1238', 'M835 1150 V1238',
  'M66 692 H300 V885 H210 V768 H66',
  'M66 1240 H968', 'M532 1240 V1362',
];

export function VenueMap({ tables, onPick, className = '' }: { tables: Record<string, MapTable>; onPick?: (key: string) => void; className?: string }) {
  const known = TABLES.filter((t) => tables[t.key]);
  const soldOut = known.length > 0 && known.every((t) => tables[t.key].state === 'vendida');
  const off = soldOut ? 'venue-off' : '';
  return (
    <figure className={`venue-map ${off} ${className}`}>
      <svg viewBox="40 230 952 1156" role="group" aria-label={soldOut ? 'Mapa de Sucht: todas las mesas están vendidas' : 'Mapa de Sucht con las mesas'} className="block h-auto w-full">
        <defs>
          <filter id="neon" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="7" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <pattern id="sold-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="12" className="venue-hatch" />
          </pattern>
        </defs>
        <g className="venue-walls" filter="url(#neon)" fill="none" strokeLinecap="square" strokeLinejoin="miter">
          {WALLS.map((d) => <path key={d} d={d} />)}
        </g>
        <g className="venue-labels flyer" textAnchor="middle">
          <text x="158" y="300" className="venue-vertical" fontSize="40">{[...'INGRESO'].map((c, i) => <tspan key={i} x="158" dy={i ? 34 : 0}>{c}</tspan>)}</text>
          <path d="M146 525 h24 l-12 18 z" className="venue-arrow" />
          <text x="182" y="746" fontSize="34">ESCALERA</text>
          <text x="880" y="612" fontSize="54" transform="rotate(90 880 612)">DJ</text>
          <text x="300" y="1322" fontSize="76" className="venue-bar">BARRA</text>
          {soldOut
            ? <g className="venue-soldout"><text x="468" y="800" fontSize="164">SOLD</text><text x="468" y="962" fontSize="164">OUT</text></g>
            : <text x="505" y="610" fontSize="84" className="venue-pista">{[...'PISTA'].map((c, i) => <tspan key={i} x="505" dy={i ? 100 : 0}>{c}</tspan>)}</text>}
        </g>
        {TABLES.map((t) => {
          const info = tables[t.key];
          const state: TableState = info?.state ?? 'cerrada';
          const can = !!onPick && !!info && (state === 'libre' || state === 'elegida');
          const big = t.key === 'LA MALA';
          const act = () => can && onPick!(t.key);
          return (
            <g
              key={t.key}
              className={`venue-table is-${state} ${can ? 'is-pickable' : ''}`}
              role={can ? 'button' : 'img'}
              tabIndex={can ? 0 : undefined}
              aria-pressed={can ? state === 'elegida' : undefined}
              aria-label={`Mesa ${t.key}${info ? `, ${info.label}` : ''}`}
              onClick={act}
              onKeyDown={(e: KeyboardEvent) => { if (can && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(); } }}
            >
              <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={big ? 14 : 8} className="venue-plate" />
              {state === 'vendida' && <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={big ? 14 : 8} fill="url(#sold-hatch)" />}
              {big ? (
                <>
                  <text x={t.x + t.w / 2} y={t.y + (state === 'vendida' ? 72 : 86)} textAnchor="middle" fontSize="70" className="flyer venue-name">LA MALA</text>
                  {state === 'vendida' && <text x={t.x + t.w / 2} y={t.y + 110} textAnchor="middle" fontSize="24" className="flyer venue-sold">Vendida</text>}
                </>
              ) : (
                <>
                  <text x={t.x + t.w / 2} y={t.y + 42} textAnchor="middle" fontSize="38" className="flyer venue-num">{t.n}</text>
                  <text x={t.x + t.w / 2} y={t.y + 70} textAnchor="middle" fontSize="17" className={`flyer ${state === 'vendida' ? 'venue-sold' : 'venue-name'}`}>{state === 'vendida' ? 'VENDIDA' : t.key}</text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
