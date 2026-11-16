import { useEffect, useState } from 'react';
import { useDB, useSession } from '@/lib/data';
import { sales, type Board } from '@/lib/data/supabase/sales';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { useGoals } from './Ranking';

export function GoalRewards({ board }: { board: Board | null }) {
  const db = useDB();
  const { user, roles } = useSession();
  const { goals } = useGoals();
  const [awarded, setAwarded] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  useEffect(() => { void sales.myGoalAwards().then((r) => { if(r.ok) setAwarded(r.value); }); }, []);
  const mine = (goals??[]).filter((g) => g.active && g.rewardTicketTypeId && (!g.promoterId || g.promoterId===user?.id));
  if (!roles.includes('rrpp') || !mine.length) return null;
  const row = board?.rows.find((r) => r.promoterId === user?.id);
  const count = (board?.basis==='ingresadas' ? row?.checkedIn : row?.entries)??0;
  return <Card className="mt-6"><CardTitle>Mis premios por objetivos</CardTitle><ul className="divide-y divide-line">
    {mine.map((g) => <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><b>{g.rewardQuantity??1} × {db.ticketTypes.find((t) => t.id===g.rewardTicketTypeId)?.name??'Mesa o entrada'}</b><p className="mt-1 text-sm text-muted">{g.minCount} entradas {board?.basis==='ingresadas' ? 'ingresadas' : 'pagadas'}{count<g.minCount ? ` · Faltan ${g.minCount-count}` : ' · Objetivo alcanzado'}</p></div>
      {awarded.includes(g.id) ? <LinkButton size="sm" href="/mi-cuenta">Ver premio</LinkButton> : <Button size="sm" variant="primary" disabled={!board || count<g.minCount || !!busy} loading={busy===g.id} onClick={async () => {
        setBusy(g.id); const r=await sales.claimGoalReward(g.id); setBusy('');
        if(report(r,'Premio canjeado. Ya tenés el QR en Mis entradas.')) setAwarded((a) => [...a,g.id]);
      }}>Canjear premio</Button>}
    </li>)}
  </ul></Card>;
}
