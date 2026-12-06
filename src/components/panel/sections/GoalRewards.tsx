import { ErrorState } from '@/components/ui/DataState';
import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/lib/data';
import { useRefs } from '@/lib/data/refs';
import { sales, type Board } from '@/lib/data/supabase/sales';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { useGoals } from './Ranking';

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
  if (!goals || !awarded) return <p role="status" className="mt-6 text-sm text-muted">Cargando premios…</p>;
  if (!mine.length) return null;
  const row = board?.rows.find((r) => r.me);
  const count = (board?.basis==='ingresadas' ? row?.checkedIn : row?.entries)??0;
  return <Card className="mt-6"><CardTitle>Mis premios por objetivos</CardTitle><ul className="divide-y divide-line">
    {mine.map((g) => <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><b>{g.rewardQuantity??1} × {ticketTypes.find((t) => t.id===g.rewardTicketTypeId)?.name??'Mesa o entrada'}</b><p className="mt-1 text-sm text-muted">{g.minCount} entradas {board?.basis==='ingresadas' ? 'ingresadas' : 'pagadas'}{count<g.minCount ? ` · Faltan ${g.minCount-count}` : ' · Objetivo alcanzado'}</p></div>
      {awarded.includes(g.id) ? <LinkButton size="sm" href="/mi-cuenta">Ver premio</LinkButton> : <Button size="sm" variant="primary" disabled={!board || count<g.minCount || !!busy} loading={busy===g.id} onClick={async () => {
        setBusy(g.id); const r=await sales.claimGoalReward(g.id); setBusy('');
        if(report(r,'Premio canjeado. Ya tenés el QR en Mis entradas.')) setAwarded((a) => [...(a ?? []),g.id]);
      }}>Canjear premio</Button>}
    </li>)}
  </ul></Card>;
}
