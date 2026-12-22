import { useCallback, useEffect, useState } from 'react';
import { sales, type Board, type BoardRow, type Goal } from '@/lib/data/supabase/sales';
import { money } from '@/lib/domain/money';
import { Badge, Card, CardTitle, Progress } from '@/components/ui/primitives';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { useLiveRefresh } from '@/lib/realtime/changes';

/**
 * Ranking de públicas (plan 14 · §4.3): todos ven cuántas vendió cada uno y quién está más cerca
 * del próximo objetivo. La plata: cada uno la suya; los dueños, la de todos. Se actualiza solo.
 */
export function useBoard(every = 30_000) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const r = await sales.promoterBoard();
    if (r.ok) { setBoard(r.value); setError(''); } else setError(r.error);
    return r.ok ? r.value : null;
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['orders', 'tickets', 'promoters', 'promoter_goals', 'promoter_payouts', 'event_roles'], () => { void load(); }, every);
  return { board, error, reload: load };
}

const medal = (i: number) => `${i + 1}º`;

export function RankingCard({ board, error, reload, showMoney = false }: { board: Board | null; error: string; reload: () => void; showMoney?: boolean | 'own' }) {
  if (error && !board) return <ErrorState message={error} retry={reload} />;
  if (!board) return <SkeletonGroup className="flex flex-col gap-2"><Skeleton className="h-8 w-40" />{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</SkeletonGroup>;
  return (
    <Card>
      <CardTitle right={<span className="text-xs text-muted">Se actualiza solo</span>}>Ranking de públicas</CardTitle>
      {!board.rows.length && <p className="text-sm text-muted">Todavía no hay públicas cargadas.</p>}
      <ol className="flex flex-col">
        {board.rows.map((r, i) => <Row key={r.promoterId} r={r} pos={i} basis={board.basis} showMoney={showMoney === 'own' ? r.me : showMoney} />)}
      </ol>
      <p className="mt-3 text-[13px] text-muted">
        Cuentan las entradas pagadas (sin los QR gratis). Mesas y vouchers suman su porcentaje aparte.
        {board.basis === 'ingresadas' ? ' Para cobrar el objetivo cuentan las que ingresaron a la fiesta.' : ''}
      </p>
    </Card>
  );
}

function Row({ r, pos, basis, showMoney }: { r: BoardRow; pos: number; basis: Board['basis']; showMoney: boolean }) {
  // El objetivo se cobra sobre la base elegida (pagadas o ingresadas): el "faltan" usa la misma.
  const counted = goalCount(basis, r);
  const left = r.nextGoal ? r.nextGoal - counted : 0;
  return (
    <li className={`flex flex-col gap-1.5 border-b border-line py-3 last:border-0 ${r.me ? 'rounded-[var(--radius-ctl)] bg-violet/10 px-2' : ''}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`num w-7 text-center ${pos < 3 ? 'font-bold text-ink' : 'text-muted'}`}>{medal(pos)}</span>
          <b className="truncate">{r.name}{r.me ? ' (vos)' : ''}</b>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {r.vipUnits > 0 && <Badge tone="vio">{r.vipUnits} VIP</Badge>}
          <b className="num text-lg">{r.entries}</b>
        </span>
      </div>
      {r.nextGoal ? (
        <div className="pl-9">
          <Progress value={counted} max={r.nextGoal} label={`${counted} de ${r.nextGoal}`} />
          <p className={`mt-1 text-[13px] ${left <= 2 ? 'font-semibold text-warn-ink' : 'text-muted'}`}>
            {left === 1 ? '¡Le falta 1!' : `Le faltan ${left}`} para {r.nextGoal}{r.nextReward ? ` → ${money(r.nextReward)}` : ''}
          </p>
        </div>
      ) : (r.goalReward ?? 0) > 0 ? <p className="pl-9 text-[13px] text-ok-ink">Llegó a todos los objetivos</p> : null}
      {showMoney && r.earned !== undefined && (
        <p className="num pl-9 text-[13px] text-muted">
          Gana {money(r.earned)} ({money(r.goalReward ?? 0)} objetivos + {money(r.vipCommission ?? 0)} de mesas/vouchers) · pagado {money(r.paid ?? 0)} · <b className={r.owed ? 'text-ink' : ''}>debe {money(r.owed ?? 0)}</b>
        </p>
      )}
    </li>
  );
}

/** Objetivos del evento (los activos se aplican a todos o a una pública puntual). */
export function useGoals() {
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const r = await sales.goals();
    if (r.ok) { setGoals(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['promoter_goals'], () => { void load(); }, 60_000);
  return { goals, error, reload: load };
}

export interface Milestone { count: number; reward: number }

/** Los hitos en plata que valen para una pública (los premios de entrada van en "Mis premios"): los generales y los suyos, de menor a mayor. Sin objetivos cargados, usa el próximo que manda la base. */
export function milestonesFor(goals: Goal[] | null, row: Pick<BoardRow, 'promoterId' | 'nextGoal' | 'nextReward'>): Milestone[] {
  const mine = (goals ?? []).filter((g) => g.active && g.reward > 0 && (!g.promoterId || g.promoterId === row.promoterId)).map((g) => ({ count: g.minCount, reward: g.reward }));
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

export function goalCount(basis: Board['basis'], row: Pick<BoardRow, 'entries' | 'checkedIn'>) {
  return basis === 'ingresadas' ? row.checkedIn : row.entries;
}
