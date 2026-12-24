import { ErrorState } from '@/components/ui/DataState';
import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/lib/data';
import { useRefs } from '@/lib/data/refs';
import { sales, type Board, type Goal } from '@/lib/data/supabase/sales';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { useGoals } from './Ranking';

/** Con varios escalones (2, 4, 6…) se ven los que puede canjear y solo el próximo; los ya canjeados se cuentan. */
export function rewardSteps(goals: Goal[], awarded: string[], count: number) {
  const open = goals.filter((g) => !awarded.includes(g.id)).sort((a, b) => a.minCount - b.minCount);
  return { ready: open.filter((g) => count >= g.minCount), next: open.find((g) => count < g.minCount) ?? null, claimed: goals.length - open.length };
}

export function GoalRewards({ board }: { board: Board | null }) {
  const ticketTypes = useRefs().data?.ticketTypes ?? [];
  const { user, roles } = useSession();
  const { goals, error: goalsError, reload: reloadGoals } = useGoals();
  const [awarded, setAwarded] = useState<string[] | null>(null);
  const [awardsError, setAwardsError] = useState('');
  const [busy, setBusy] = useState('');
  const reloadAwards = useCallback(async () => {
    const r = await sales.myGoalAwards();
    if (r.ok) { setAwarded(r.value); setAwardsError(''); } else { setAwarded(null); setAwardsError(r.error); }
  }, []);
  useEffect(() => { void reloadAwards(); }, [reloadAwards]);
  const mine = (goals??[]).filter((g) => g.active && g.rewardTicketTypeId && (!g.promoterId || g.promoterId===user?.id));
  if (!roles.includes('rrpp')) return null;
  if (goalsError || awardsError) return <ErrorState title="No pudimos cargar tus premios." message={goalsError || awardsError} retry={() => { void reloadGoals(); void reloadAwards(); }} />;
  if (goals && !mine.length) return null;
  // Sin ranking no se sabe cuánto lleva: el ranking de abajo muestra el error y su reintento.
  if (!board) return null;
  if (!goals || !awarded) return <p role="status" className="mt-6 text-sm text-muted">Cargando premios…</p>;
  const row = board.rows.find((r) => r.me);
  const count = row?.rewardPoints ?? (board.basis === 'ingresadas' ? row?.checkedIn : row?.entries) ?? 0;
  const { ready, next, claimed } = rewardSteps(mine, awarded, count);
  const prize = (g: Goal) => `${g.rewardQuantity ?? 1} × ${ticketTypes.find((t) => t.id === g.rewardTicketTypeId)?.name ?? 'Mesa o entrada'}`;
  return (
    <Card className="mt-6">
      <CardTitle>Mis premios por objetivos</CardTitle>
      <p className="mt-1 text-sm text-muted">Cada entrada {board.basis === 'ingresadas' ? 'que ingresa' : 'pagada'} suma 1. Cada promo para grupos suma 2, sea para 2 o para 5. Las VIP no suman.</p>
      <ul className="divide-y divide-line">
        {ready.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><b>{prize(g)}</b>{board.over ? <p className="mt-1 text-sm text-muted">Llegaste a {g.minCount}, pero la fiesta ya terminó: no se puede canjear.</p> : row?.heldGoals && !row.heldGoals.includes(g.id) ? <p className="mt-1 text-sm text-warn-ink">Llegaste a {g.minCount}. Por ahora no queda lugar: los dueños ya lo saben, y cuando haya uno es para vos.</p> : <p className="mt-1 text-sm text-muted">Llegaste a {g.minCount}: ya es tuyo{row?.heldGoals ? ' y tu lugar está guardado' : ''}</p>}</div>
            <Button size="sm" variant="primary" disabled={!!busy || !!board.over || (!!row?.heldGoals && !row.heldGoals.includes(g.id))} loading={busy === g.id} onClick={async () => {
              setBusy(g.id); const r = await sales.claimGoalReward(g.id); setBusy('');
              if (report(r, 'Premio canjeado. Ya tenés el QR en Mis entradas.')) setAwarded((a) => [...(a ?? []), g.id]);
            }}>Canjear premio</Button>
          </li>
        ))}
        {next && (
          <li className="py-3"><b>{prize(next)}</b><p className="mt-1 text-sm text-muted">Próximo premio: vas {count} de {next.minCount}</p></li>
        )}
        {claimed > 0 && (
          <li className="flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="text-sm text-muted">{claimed === 1 ? 'Canjeaste 1 premio' : `Canjeaste ${claimed} premios`}</p>
            <LinkButton size="sm" href="/mi-cuenta">{claimed === 1 ? 'Ver premio' : 'Ver premios'}</LinkButton>
          </li>
        )}
      </ul>
    </Card>
  );
}
