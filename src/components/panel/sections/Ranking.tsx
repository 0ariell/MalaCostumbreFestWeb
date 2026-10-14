import { useCallback, useEffect, useState } from 'react';
import { sales, type Board, type BoardRow } from '@/lib/data/supabase/sales';
import { money } from '@/lib/domain/money';
import { Badge, Card, CardTitle, Progress } from '@/components/ui/primitives';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';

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
  }, []);
  useEffect(() => { void load(); const id = setInterval(load, every); return () => clearInterval(id); }, [load, every]);
  return { board, error, reload: load };
}

const medal = (i: number) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`);

export function RankingCard({ board, error, reload, showMoney = false }: { board: Board | null; error: string; reload: () => void; showMoney?: boolean }) {
  if (error && !board) return <ErrorState message={error} retry={reload} />;
  if (!board) return <SkeletonGroup className="flex flex-col gap-2"><Skeleton className="h-8 w-40" />{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</SkeletonGroup>;
  return (
    <Card>
      <CardTitle right={<span className="text-xs text-muted">Se actualiza solo</span>}>Ranking de públicas</CardTitle>
      {!board.rows.length && <p className="text-sm text-muted">Todavía no hay públicas cargadas.</p>}
      <ol className="flex flex-col">
        {board.rows.map((r, i) => <Row key={r.promoterId} r={r} pos={i} showMoney={showMoney} />)}
      </ol>
      <p className="mt-3 text-[13px] text-muted">
        Cuentan las entradas pagadas (sin los QR gratis). Mesas y vouchers suman su porcentaje aparte.
        {board.basis === 'ingresadas' ? ' Para cobrar el objetivo cuentan las que ingresaron a la fiesta.' : ''}
      </p>
    </Card>
  );
}

function Row({ r, pos, showMoney }: { r: BoardRow; pos: number; showMoney: boolean }) {
  const left = r.nextGoal ? r.nextGoal - r.entries : 0;
  return (
    <li className={`flex flex-col gap-1.5 border-b border-line py-3 last:border-0 ${r.me ? 'rounded-[var(--radius-ctl)] bg-violet/10 px-2' : ''}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className="num w-7 text-center text-lg">{medal(pos)}</span>
          <b className="truncate">{r.name}{r.me ? ' (vos)' : ''}</b>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {r.vipUnits > 0 && <Badge tone="vio">{r.vipUnits} VIP</Badge>}
          <b className="num text-lg">{r.entries}</b>
        </span>
      </div>
      {r.nextGoal ? (
        <div className="pl-9">
          <Progress value={r.entries} max={r.nextGoal} label={`${r.entries} de ${r.nextGoal}`} />
          <p className={`mt-1 text-[13px] ${left <= 2 ? 'font-semibold text-warn-ink' : 'text-muted'}`}>
            {left === 1 ? '¡Le falta 1!' : `Le faltan ${left}`} para {r.nextGoal}{r.nextReward ? ` → ${money(r.nextReward)}` : ''}
          </p>
        </div>
      ) : r.entries > 0 ? <p className="pl-9 text-[13px] text-ok-ink">Llegó a todos los objetivos</p> : null}
      {showMoney && r.earned !== undefined && (
        <p className="num pl-9 text-[13px] text-muted">
          Gana {money(r.earned)} ({money(r.goalReward ?? 0)} objetivos + {money(r.vipCommission ?? 0)} de mesas/vouchers) · pagado {money(r.paid ?? 0)} · <b className={r.owed ? 'text-ink' : ''}>debe {money(r.owed ?? 0)}</b>
        </p>
      )}
    </li>
  );
}
