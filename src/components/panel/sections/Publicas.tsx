import { useEffect, useState } from 'react';
import { api, useDB } from '@/lib/data';
import { sales, type BoardRow, type Goal } from '@/lib/data/supabase/sales';
import { money } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field, ListRow, Modal } from '@/components/ui/primitives';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { RankingCard, useBoard } from './Ranking';

/**
 * Públicas (plan 14 · §4): ranking con la plata de cada uno, objetivos por cantidad (se le paga
 * a todo el que llegue), % de mesas y vouchers (se edita en Precios y entradas) y liquidación.
 */
export default function Publicas() {
  const { board, error, reload } = useBoard();
  const [paying, setPaying] = useState<BoardRow | null>(null);

  function exportCsv() {
    if (!board) return;
    downloadCsv('liquidacion-publicas.csv', [
      ['Pública', 'Entradas', 'Ingresaron', 'Mesas/vouchers', 'Ventas VIP', 'Comisión VIP', 'Objetivos', 'Total', 'Pagado', 'Debe'],
      ...board.rows.map((r) => [r.name, r.entries, r.checkedIn, r.vipUnits, r.vipAmount ?? 0, r.vipCommission ?? 0, r.goalReward ?? 0, r.earned ?? 0, r.paid ?? 0, r.owed ?? 0]),
    ]);
  }

  return (
    <>
      <PageHeader title="Públicas">
        <Button size="sm" onClick={exportCsv} disabled={!board}>Exportar liquidación</Button>
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <RankingCard board={board} error={error} reload={reload} showMoney />
          {board && board.rows.some((r) => (r.owed ?? 0) > 0) && (
            <Card>
              <CardTitle>Para pagar</CardTitle>
              {board.rows.filter((r) => (r.owed ?? 0) > 0).map((r) => (
                <ListRow key={r.promoterId}>
                  <span>{r.name} · <b className="num">{money(r.owed!)}</b></span>
                  <Button size="sm" onClick={() => setPaying(r)}>Marcar pagado</Button>
                </ListRow>
              ))}
            </Card>
          )}
        </div>
        <GoalsCard onChange={reload} mode={board?.mode} basis={board?.basis} />
      </div>
      <PayModal row={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); void reload(); }} />
    </>
  );
}

function GoalsCard({ onChange, mode, basis }: { onChange: () => void; mode?: string; basis?: string }) {
  const db = useDB();
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [f, setF] = useState({ minCount: 10, reward: 20000, promoterId: '' });
  const [busy, setBusy] = useState(false);
  const load = async () => { const r = await sales.goals(); if (r.ok) setGoals(r.value); };
  useEffect(() => { void load(); }, []);
  const name = (id: string | null) => (id ? db.profiles.find((p) => p.id === id)?.name ?? 'Pública' : 'Todos');
  const promoters = db.roles.filter((r) => r.role === 'rrpp');

  async function add() {
    setBusy(true);
    const r = await sales.addGoal(f.minCount, f.reward, f.promoterId || null);
    setBusy(false);
    if (report(r, 'Objetivo agregado')) { void load(); onChange(); }
  }
  async function toggle(g: Goal) {
    if (report(await sales.setGoalActive(g.id, !g.active), g.active ? 'Objetivo pausado' : 'Objetivo activo')) { void load(); onChange(); }
  }
  async function setSetting(patch: Record<string, string>) {
    if (report(await api.updateSettings(patch), 'Guardado')) onChange();
  }

  return (
    <Card>
      <CardTitle>Objetivos de entradas</CardTitle>
      <p className="mb-3 text-sm text-muted">Se le paga a cada pública que llegue. Mesas y vouchers no cuentan acá: tienen su % (Precios y entradas).</p>
      {goals === null ? <p className="text-sm text-muted">Cargando…</p> : goals.length === 0 ? <p className="text-sm text-muted">Todavía no hay objetivos.</p> : goals.map((g) => (
        <ListRow key={g.id}>
          <span className={g.active ? '' : 'text-faint line-through'}><b className="num">{g.minCount}</b> entradas → <b className="num">{money(g.reward)}</b> <span className="text-xs text-muted">· {name(g.promoterId)}</span></span>
          <Button size="sm" variant="ghost" onClick={() => toggle(g)}>{g.active ? 'Pausar' : 'Activar'}</Button>
        </ListRow>
      ))}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label="Al vender"><input id="goal-min" className="input num" type="number" min={1} value={f.minCount} onChange={(e) => setF({ ...f, minCount: Number(e.target.value) })} /></Field>
        <Field label="Se paga"><MoneyInput id="goal-reward" className="input num" value={f.reward} onChange={(e) => setF({ ...f, reward: Number(e.target.value) })} /></Field>
        <Field label="Para">
          <select id="goal-who" className="input" value={f.promoterId} onChange={(e) => setF({ ...f, promoterId: e.target.value })}>
            <option value="">Todos</option>
            {promoters.map((p) => <option key={p.userId} value={p.userId}>{name(p.userId)}</option>)}
          </select>
        </Field>
      </div>
      <Button className="mt-3" variant="primary" loading={busy} onClick={add}>Agregar objetivo</Button>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <Field label="Con varios objetivos" hint="Ej. llegó a 25: ¿cobra solo el de 25 o el de 10 + el de 25?">
          <select id="goal-mode" className="input" value={mode ?? 'mayor'} onChange={(e) => setSetting({ goalMode: e.target.value })}>
            <option value="mayor">Se paga el más alto alcanzado</option><option value="acumulado">Se suman todos los alcanzados</option>
          </select>
        </Field>
        <Field label="Para cobrar cuentan" hint="Ingresadas evita compras falsas para inflar.">
          <select id="goal-basis" className="input" value={basis ?? 'pagadas'} onChange={(e) => setSetting({ goalBasis: e.target.value })}>
            <option value="pagadas">Las entradas pagadas</option><option value="ingresadas">Solo las que ingresaron</option>
          </select>
        </Field>
      </div>
    </Card>
  );
}

function PayModal({ row, onClose, onDone }: { row: BoardRow | null; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAmount(row?.owed ?? 0); setNote(''); }, [row]);
  async function save() {
    if (!row) return;
    setBusy(true);
    const r = await sales.payPromoter(row.promoterId, amount, note);
    setBusy(false);
    if (report(r, `Pago a ${row.name} registrado`)) onDone();
  }
  return (
    <Modal open={!!row} onClose={onClose} title={`Pagar a ${row?.name ?? ''}`}>
      <p className="text-sm text-muted">Se le debe {money(row?.owed ?? 0)}. Queda registrado en la liquidación y en el historial.</p>
      <Field label="Monto pagado"><MoneyInput id="pay-amount" className="input num" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></Field>
      <Field label="Nota (opcional)"><input id="pay-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Transferencia, efectivo…" /></Field>
      <Button variant="primary" loading={busy} onClick={save}>Registrar pago</Button>
    </Modal>
  );
}
