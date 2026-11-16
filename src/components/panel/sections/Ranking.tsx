import { useCallback, useEffect, useState } from 'react';
import { sales, type Board, type BoardRow, type Goal } from '@/lib/data/supabase/sales';
import { money } from '@/lib/domain/money';
import { useLiveRefresh } from '@/lib/realtime/changes';

/**
 * Ventas de públicas por alcance: propias, equipo asignado o todas para el dueño.
 * No se carga un ranking compartido para una pública.
 */
export function useBoard(every = 30_000) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const r = await sales.promoterBoard();
    if (r.ok) { setBoard(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['orders', 'tickets', 'promoters', 'promoter_goals', 'promoter_payouts', 'event_roles'], () => { void load(); }, every);
  return { board, error, reload: load };
}

/** Objetivos del evento (los activos se aplican a todos o a una pública puntual). */
export function useGoals() {
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const load = useCallback(async () => { const r = await sales.goals(); setGoals(r.ok ? r.value : []); }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['promoter_goals'], () => { void load(); }, 60_000);
  return { goals, reload: load };
}

export interface Milestone { count: number; reward: number }

/** Los hitos que valen para una pública: los generales y los suyos, de menor a mayor. Sin objetivos cargados, usa el próximo que manda la base. */
export function milestonesFor(goals: Goal[] | null, row: Pick<BoardRow, 'promoterId' | 'nextGoal' | 'nextReward'>): Milestone[] {
  const mine = (goals ?? []).filter((g) => g.active && (!g.promoterId || g.promoterId === row.promoterId)).map((g) => ({ count: g.minCount, reward: g.reward }));
  if (!mine.length && row.nextGoal) mine.push({ count: row.nextGoal, reward: row.nextReward ?? 0 });
  return mine.sort((a, b) => a.count - b.count);
}

/**
 * Línea de recorrido: de 0 al último objetivo, con una marca en cada hito.
 * Lo recorrido va en violeta; los hitos alcanzados se pintan, los que faltan quedan huecos.
 * `labels` muestra debajo cuánto hay que vender y cuánto se cobra en cada hito.
 */
export function GoalTrack({ entries, milestones, labels = false, name }: { entries: number; milestones: Milestone[]; labels?: boolean; name?: string }) {
  if (!milestones.length) return null;
  const top = milestones.at(-1)!.count;
  const end = Math.max(top, entries);
  const at = (n: number) => `${Math.min(100, (n / end) * 100)}%`;
  const next = milestones.find((m) => m.count > entries);
  const label = next ? `${name ? `${name}: ` : ''}${entries} de ${next.count} para el próximo objetivo` : `${name ? `${name}: ` : ''}llegó a todos los objetivos`;
  return (
    <div className={labels ? 'pb-9' : ''}>
      <div className="relative mx-2 h-6" role="progressbar" aria-valuemin={0} aria-valuemax={top} aria-valuenow={entries} aria-label={label}>
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-surface-3" />
        <div className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full bg-violet transition-[width] duration-500 ease-out" style={{ width: at(entries) }} />
        {milestones.map((m) => {
          const done = entries >= m.count;
          return (
            <span key={m.count} title={`${m.count} entradas → ${money(m.reward)}${done ? ' · logrado' : ''}`}
              className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${done ? 'border-violet bg-violet' : 'border-line-strong bg-surface'}`} style={{ left: at(m.count) }}>
              {labels && (
                <span className={`num absolute top-5 text-[12px] leading-tight whitespace-nowrap ${m.count === top && m.count / end > 0.85 ? 'right-0 text-right' : m.count / end < 0.1 ? 'left-0' : 'left-1/2 -translate-x-1/2 text-center'} ${done ? 'text-ink' : 'text-muted'}`}>
                  <b className="block text-[13px]">{m.count}</b>{money(m.reward)}
                </span>
              )}
            </span>
          );
        })}
        {/* Dónde está hoy: un punto con anillo del color de la superficie, para que se lea sobre la línea. */}
        <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-[3px] ring-surface" style={{ left: at(entries) }} aria-hidden />
      </div>
    </div>
  );
}

/** Texto corto debajo de la línea: cuánto falta para el próximo hito, o que ya llegó. */
export function goalLine(entries: number, milestones: Milestone[], who: 'vos' | 'ella' = 'ella') {
  const next = milestones.find((m) => m.count > entries);
  if (!milestones.length) return 'Sin objetivos cargados';
  if (!next) return who === 'vos' ? 'Llegaste a todos los objetivos' : 'Llegó a todos los objetivos';
  const left = next.count - entries;
  const falta = who === 'vos' ? (left === 1 ? '¡Te falta 1!' : `Te faltan ${left}`) : (left === 1 ? '¡Le falta 1!' : `Le faltan ${left}`);
  return `${falta} para ${next.count} → ${money(next.reward)}`;
}
