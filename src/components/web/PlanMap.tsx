import type { CSSProperties } from 'react';
import type { Plan, Spot } from '@/lib/domain/venuePlan';
import type { MapTable } from './venueKeys';

/**
 * Plano del lugar con las mesas vivas (F6.3): la imagen que cargó el dueño y, encima, cada mesa en su lugar con su
 * estado: libre (borde que late; se toca para reservarla), elegida (blanca, con tilde), vendida (apagada) o cerrada.
 * Las mesas sin entrada (o cuya entrada ya no está a la venta) se dibujan con su número pero no se pueden tocar.
 * Todo va en porcentaje de la imagen: se ve igual en un celular y en una compu.
 */
export function PlanMap({ plan, tables, onPick, title }: {
  plan: Plan;
  /** Estado de cada mesa a la venta, por id de entrada. */
  tables: Record<string, MapTable>;
  onPick?: (ticketTypeId: string) => void;
  title: string;
}) {
  const live = plan.tables.filter((s) => s.ticketTypeId && tables[s.ticketTypeId]);
  const free = new Set(live.filter((s) => tables[s.ticketTypeId!].state === 'libre').map((s) => s.ticketTypeId)).size;
  const summary = !live.length ? '' : free === 0 ? 'no quedan mesas libres' : free === 1 ? 'queda 1 mesa libre' : `quedan ${free} mesas libres`;
  return (
    <div role="group" aria-label={`${title}${summary ? `: ${summary}` : ''}${onPick && free ? '. Tocá una mesa libre para reservarla.' : ''}`}
      className="relative w-full select-none" style={plan.ratio ? { aspectRatio: String(plan.ratio) } : undefined}>
      <img src={plan.image} alt="" loading="lazy" decoding="async" className={`block w-full ${plan.ratio ? 'h-full object-fill' : 'h-auto'}`} />
      {plan.tables.map((s) => <PlanSpot key={s.id} s={s} info={s.ticketTypeId ? tables[s.ticketTypeId] : undefined} onPick={onPick} />)}
    </div>
  );
}

function PlanSpot({ s, info, onPick }: { s: Spot; info?: MapTable; onPick?: (ticketTypeId: string) => void }) {
  const state = info?.state;
  const can = !!onPick && !!s.ticketTypeId && (state === 'libre' || state === 'elegida');
  const box: CSSProperties = { left: `${s.x - s.w / 2}%`, top: `${s.y - s.h / 2}%`, width: `${s.w}%`, height: `${s.h}%` };
  const shape = s.shape === 'round' ? 'rounded-full' : 'rounded-[10px]';
  const label = `Mesa ${s.n}${info ? `, ${info.label}` : ''}`;
  const look =
    state === 'elegida' ? 'border-white bg-white text-black'
    : state === 'libre' ? 'border-white bg-black/30 text-white'
    : state === 'vendida' ? 'border-white/20 bg-black/75 text-white/60'
    : 'border-white/25 bg-black/45 text-white/55';
  // El número se achica con la mesa (en mesas chicas de un plano grande no se pasa del borde).
  const text = <span className={`flyer pointer-events-none leading-none ${state === 'vendida' ? 'line-through decoration-2' : ''}`} style={{ fontSize: 'clamp(10px, 34cqw, 24px)' }}>{s.n}</span>;
  const cls = `absolute grid place-items-center border-2 ${shape} ${look} [container-type:inline-size]`;
  if (!can) return <span role="img" aria-label={label} className={cls} style={box}>{text}</span>;
  return (
    <button type="button" aria-label={label} aria-pressed={state === 'elegida'} onClick={() => onPick!(s.ticketTypeId!)} style={box}
      className={`${cls} cursor-pointer outline-none before:absolute before:-inset-2.5 before:content-[''] focus-visible:ring-4 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black ${state === 'libre' ? 'motion-safe:animate-pulse hover:bg-white/25' : ''}`}>
      {text}
      {state === 'elegida' && <span aria-hidden className="absolute -top-2.5 -right-2.5 grid size-6 place-items-center rounded-full border-2 border-white bg-black">
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3.5 8.5 3 3 6-7" /></svg>
      </span>}
    </button>
  );
}

/** Leyenda de los estados, debajo del plano. */
export function PlanLegend({ hint }: { hint?: boolean }) {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-white/75">
      <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 shrink-0 rounded-[4px] border-2 border-white" />Libre</span>
      <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 shrink-0 rounded-[4px] bg-white" />Elegida</span>
      <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 shrink-0 rounded-[4px] bg-white/20" />Vendida</span>
      {hint && <span className="w-full text-white/60">Tocá una mesa libre para reservarla.</span>}
    </p>
  );
}
