import { useMemo, useState } from 'react';
import { asDB, useRefs } from '@/lib/data/refs';
import { type Board, type BoardRow, type Goal } from '@/lib/data/supabase/sales';
import { money } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState, ListBox, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { PageHeader } from './shared';
import { GoalTrack, goalCount, goalLine, milestonesFor, useBoard, useGoals } from './Ranking';
import { Movimiento } from './publicas/Movimiento';
import { GoalsSettings, PayModal, SalesPermissions } from './publicas/Partes';

/**
 * Públicas (plan 14 · §4), vista del dueño. De arriba abajo, en el orden en que se mira:
 * cuánto vendieron y cuánto se les debe; qué tan cerca está cada una de sus objetivos;
 * el ranking con la plata (y el pago, en la misma fila); y al final, cómo se configuran los objetivos.
 */
export default function Publicas() {
  const { board, error, reload } = useBoard();
  const { goals, error: goalsError, reload: reloadGoals } = useGoals();
  // Nombres, entradas y públicas salen de los datos básicos compartidos (F5.4), no de "toda la base".
  const refs = useRefs();
  const db = useMemo(() => (refs.data ? asDB(refs.data) : null), [refs.data]);
  const [paying, setPaying] = useState<BoardRow | null>(null);

  function exportCsv() {
    if (!board) return;
    downloadCsv('liquidacion-publicas.csv', [
      ['Pública', 'Entradas', 'Ingresaron', 'Mesas/vouchers', 'Ventas VIP', 'Comisión VIP', 'Objetivos', 'Total', 'Pagado', 'Debe'],
      ...board.rows.map((r) => [r.name, r.entries, r.checkedIn, r.vipUnits, r.vipAmount ?? 0, r.vipCommission ?? 0, r.goalReward ?? 0, r.earned ?? 0, r.paid ?? 0, r.owed ?? 0]),
    ]);
  }

  const header = (
    <PageHeader title="Públicas" description="Cuánto vende cada una, qué tan cerca está de sus objetivos y cuánto se le debe.">
      <Button size="sm" onClick={exportCsv} disabled={!board?.rows.length}>Exportar liquidación</Button>
    </PageHeader>
  );
  // Si ya hay datos y falla una actualización, se sigue mostrando lo último con un aviso (no se cierra un pago a medias).
  if (error && !board) return <>{header}<ErrorState message={error} retry={reload} /></>;
  if (refs.error && !db) return <>{header}<ErrorState message={refs.error} retry={() => void refs.refetch()} /></>;
  if (!board || !db) return <>{header}<SkeletonGroup className="flex flex-col gap-3"><Skeleton className="h-24 rounded-[var(--radius-box)]" />{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</SkeletonGroup></>;

  const sum = (k: keyof BoardRow) => board.rows.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  // Solo lo que realmente se debe: un saldo a favor de una pública no compensa lo que se le debe a otra.
  const owedTotal = board.rows.reduce((a, r) => a + Math.max(0, r.owed ?? 0), 0);
  const refresh = () => { void reload(); void reloadGoals(); };
  return (
    <>
      {header}
      {error && <ErrorState className="mb-4" title="No pudimos actualizar la liquidación." message={`Se muestra lo último que cargó. ${error}`} retry={reload} />}
      {!board.rows.length ? (
        <EmptyState title="Todavía no hay públicas" action={<a className="underline underline-offset-4" href="/panel/usuarios">Ir a Accesos del equipo</a>}>
          Sumá a cada pública desde Accesos del equipo con el rol Pública: le llega su link de venta y aparece acá.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          <StatGrid>
            <Stat label="Entradas vendidas por públicas" value={sum('entries')} sub={`${board.rows.length} ${board.rows.length === 1 ? 'pública' : 'públicas'} · ${sum('checkedIn')} ya ingresaron`} />
            <Stat label="Falta pagarles" value={money(owedTotal)} sub={`Ya se pagó ${money(sum('paid'))}`} tone={owedTotal > 0 ? 'warn' : undefined} />
          </StatGrid>

          <Movimiento />

          <SalesPermissions db={db} board={board} />

          {goalsError ? <ErrorState title="No pudimos cargar los objetivos." message={goalsError} retry={reloadGoals} /> : <GoalsProgress board={board} goals={goals} />}
          <Ranking board={board} onPay={setPaying} />
          {!goalsError && <GoalsSettings db={db} goals={goals} board={board} onChange={refresh} />}
        </div>
      )}
      <PayModal reload={reload} row={paying ? board.rows.find((r) => r.promoterId === paying.promoterId) ?? null : null} onClose={() => setPaying(null)} onDone={() => { setPaying(null); void reload(); }} />
    </>
  );
}

/** Objetivos: una línea de recorrido por pública, con la escala de hitos arriba. */
export function GoalsProgress({ board, goals }: { board: Board; goals: Goal[] | null }) {
  const general = milestonesFor(goals?.filter((g) => !g.promoterId) ?? null, { promoterId: '', nextGoal: null, nextReward: null });
  const rows = board.rows.map((r) => ({ r, ms: milestonesFor(goals, r) })).filter((x) => x.ms.length);
  // Solo premios de entrada: no hay plata que recorrer (se ven en "Configurar objetivos").
  if (!rows.length && goals?.some((g) => g.active)) return null;
  return (
    <section aria-labelledby="obj">
      <SectionLabel id="obj" right={<a href="#configurar-objetivos">Configurar</a>}>Objetivos</SectionLabel>
      {!rows.length ? (
        <p className="rounded-[var(--radius-box)] border border-dashed border-line-strong px-5 py-4 text-[15px] text-muted">
          Todavía no hay objetivos. Cargá el primero abajo (por ejemplo, 10 entradas → $20.000) y acá vas a ver qué tan cerca está cada pública.
        </p>
      ) : (
        <ListBox>
          {general.length > 0 && (
            <div className="hidden grid-cols-[11rem_minmax(0,1fr)_14rem] items-start gap-4 border-b border-line pt-4 md:grid">
              <span className="pt-1 text-[13px] text-muted">Hitos para todas</span>
              <GoalTrack entries={0} milestones={general} labels />
              <span />
            </div>
          )}
          {rows.map(({ r, ms }) => (
            <div key={r.promoterId} className="grid gap-x-4 gap-y-1 border-b border-line py-3.5 last:border-b-0 md:grid-cols-[11rem_minmax(0,1fr)_14rem] md:items-center">
              <span className="flex min-w-0 items-baseline justify-between gap-2 md:block">
                <b className="block truncate">{r.name}</b>
                <span className="num text-[13px] text-muted">{goalCount(board.basis, r)} {board.basis === 'ingresadas' ? 'ingresadas' : 'pagadas'}</span>
              </span>
              <GoalTrack entries={goalCount(board.basis, r)} milestones={ms} name={r.name} labels={!general.length} />
              <span className={`text-[13px] md:text-right ${ms.find((m) => m.count > goalCount(board.basis, r) && m.count - goalCount(board.basis, r) <= 2) ? 'font-semibold text-warn-ink' : 'text-muted'}`}>{goalLine(goalCount(board.basis, r), ms)}</span>
            </div>
          ))}
        </ListBox>
      )}
      {board.basis === 'ingresadas' && <p className="mt-2 text-[13px] text-muted">Para cobrar un objetivo cuentan solo las entradas que ingresaron a la fiesta.</p>}
    </section>
  );
}

const medal = (i: number) => `${i + 1}º`;

/** Ranking con la plata: en la compu una tabla; en el celular, una fila por pública. "Marcar pagado" va en la fila. */
function Ranking({ board, onPay }: { board: Board; onPay: (r: BoardRow) => void }) {
  return (
    <section aria-labelledby="rank">
      <SectionLabel id="rank" right={<span>Se actualiza solo</span>}>Ranking y liquidación</SectionLabel>
      <div className="hidden overflow-x-auto rounded-[var(--radius-box)] border border-line bg-surface md:block">
        <table className="w-full border-collapse text-[15px]">
          <thead>
            <tr className="border-b border-line-strong text-left text-[13px] text-muted [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
              <th className="w-12">#</th><th>Pública</th><th className="text-right">Entradas</th><th className="text-right">Ingresaron</th><th className="text-right">VIP</th>
              <th className="text-right">Gana</th><th className="text-right">Pagado</th><th className="text-right">Debe</th><th><span className="sr-only">Acción</span></th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((r, i) => (
              <tr key={r.promoterId} className="num border-b border-line last:border-b-0 hover:bg-surface-2/60 [&>td]:px-4 [&>td]:py-3">
                <td className="text-muted">{medal(i)}</td>
                <td className="font-semibold">{r.name}</td>
                <td className="text-right font-bold">{r.entries}</td>
                <td className="text-right text-muted">{r.checkedIn}</td>
                <td className="text-right">{r.vipUnits ? <Badge tone="vio">{r.vipUnits}</Badge> : <span className="text-faint">—</span>}</td>
                <td className="text-right">{money(r.earned ?? 0)}</td>
                <td className="text-right text-muted">{money(r.paid ?? 0)}</td>
                <td className={`text-right ${(r.owed ?? 0) > 0 ? 'font-bold text-ink' : 'text-muted'}`}>{money(r.owed ?? 0)}</td>
                <td className="w-40 text-right">{(r.owed ?? 0) > 0 && <Button size="sm" onClick={() => onPay(r)}>Marcar pagado</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ListBox className="md:hidden">
        {board.rows.map((r, i) => (
          <div key={r.promoterId} className="border-b border-line py-3.5 last:border-b-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-2"><span className="num w-7 shrink-0 text-muted">{medal(i)}</span><b className="truncate">{r.name}</b></span>
              <span className="num shrink-0"><b className="text-lg">{r.entries}</b> <span className="text-[13px] text-muted">entradas{r.vipUnits ? ` · ${r.vipUnits} VIP` : ''}</span></span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3 pl-9">
              <span className="num text-[13px] text-muted">Gana {money(r.earned ?? 0)} · debe <b className={(r.owed ?? 0) > 0 ? 'text-ink' : ''}>{money(r.owed ?? 0)}</b></span>
              {(r.owed ?? 0) > 0 && <Button size="sm" onClick={() => onPay(r)}>Marcar pagado</Button>}
            </div>
          </div>
        ))}
      </ListBox>
      <p className="mt-2 text-[13px] text-muted">Cuentan las entradas pagadas (sin los QR gratis). Mesas y vouchers suman su porcentaje aparte (se cambia en Precios y entradas).</p>
    </section>
  );
}
