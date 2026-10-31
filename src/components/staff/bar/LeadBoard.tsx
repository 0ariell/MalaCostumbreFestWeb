import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { EmptyState, Field, Modal } from '@/components/ui/primitives';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { toast } from '@/components/ui/toast';
import { bar, type Board, type BoardRequest, type BoardShift } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';
import { ago, hour, itemsText, METHOD_LABEL } from './format';
import { StockCount } from './StockCount';
import { useLiveRefresh } from '@/lib/realtime/changes';

type Action = { kind: 'withdraw'; shift: BoardShift } | { kind: 'close'; shift: BoardShift } | { kind: 'reject'; request: BoardRequest } | null;

/**
 * Pantalla del encargado: las cajas abiertas con la plata que deberían tener, retiros durante la noche
 * y los pedidos para deshacer ventas que el barman no pudo anular solo (pasaron más de 5 minutos).
 */
export function LeadBoard({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState<Action>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [counting, setCounting] = useState(false);
  const load = useCallback(async () => {
    const r = await bar.board();
    if (r.ok) { setBoard(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => {
    if (!open) return;
    setBoard(null); void load();
  }, [open, load]);
  useLiveRefresh(['bar_shifts', 'bar_void_requests', 'bar_sales', 'bar_withdrawals', 'bar_closings', 'bar_stock_counts'], () => { if (open) void load(); }, 15_000);

  async function decide(r: BoardRequest, approve: boolean, note?: string) {
    setBusy(r.id);
    const res = await bar.decide(r.id, approve, note);
    setBusy(null);
    if (!res.ok) return toast(res.error, 'bad');
    toast(approve ? 'Aprobado: la venta se deshizo.' : 'Rechazado: la venta queda cobrada.');
    setAction(null);
    await load();
    onChanged();
  }

  return (
    <Modal open={open} onClose={onClose} title="Cajas y pedidos">
      {error && !board && <ErrorState title="No pudimos cargar las cajas." message={error} retry={() => void load()} />}
      {!board && !error && <SkeletonGroup label="Cargando cajas y pedidos"><Skeleton className="h-24" /><Skeleton className="h-24" /></SkeletonGroup>}
      {board && (
        <>
          <section aria-labelledby="lead-requests">
            <h3 id="lead-requests" className="mb-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Pedidos para deshacer{board.requests.length ? ` · ${board.requests.length}` : ''}</h3>
            {board.requests.length === 0 && <p className="py-2 text-[16px] text-muted">No hay pedidos esperando.</p>}
            {board.requests.map((r) => (
              <article key={r.id} className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-[17px] font-semibold">{r.who}<span className="font-normal text-muted">{r.station ? ` · ${r.station}` : ''}</span></p>
                  <span className="shrink-0 text-[14px] text-muted">{ago(r.requestedAt)}</span>
                </div>
                <p className="text-[16px]">{itemsText(r.items)} · <b className="num">{money(r.total)}</b>{r.method ? <span className="text-muted"> · {METHOD_LABEL[r.method] ?? r.method}</span> : null}<span className="text-muted"> · vendida a las {hour(r.saleAt)}</span></p>
                <p className="rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2 text-[16px]">“{r.reason}”</p>
                {r.own ? (
                  <p className="text-[14px] font-semibold text-warn-ink">Es tuyo: lo tiene que resolver otra persona.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="primary" className="h-14 text-[17px]" loading={busy === r.id} disabled={!!busy} onClick={() => void decide(r, true)}>Aprobar</Button>
                    <Button variant="secondary" className="h-14 text-[17px]" disabled={!!busy} onClick={() => setAction({ kind: 'reject', request: r })}>Rechazar</Button>
                  </div>
                )}
              </article>
            ))}
          </section>

          <section aria-labelledby="lead-shifts">
            <h3 id="lead-shifts" className="mb-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Cajas abiertas{board.shifts.length ? ` · ${board.shifts.length}` : ''}</h3>
            {board.shifts.length === 0 && <EmptyState title="No hay cajas abiertas">Cuando alguien abra su caja, aparece acá.</EmptyState>}
            {board.shifts.map((s) => (
              <article key={s.id} className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-[17px] font-semibold">{s.name}<span className="font-normal text-muted"> · {s.station}</span></p>
                  <span className="shrink-0 text-[14px] text-muted">abrió {ago(s.openedAt)}</span>
                </div>
                <p className="flex items-baseline justify-between gap-3"><span className="text-[15px] text-muted">Debería tener</span><b className="num text-[28px] leading-none [font-stretch:110%]">{money(s.expected)}</b></p>
                <p className="text-[14px] text-muted">Fondo {money(s.float)} · efectivo {money(s.cash)} · retiros {money(s.withdrawn)} · {s.sales} {s.sales === 1 ? 'venta' : 'ventas'}{s.voids ? ` · ${s.voids} deshechas` : ''}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="primary" className="h-14 text-[16px]" onClick={() => setAction({ kind: 'withdraw', shift: s })}>Retirar plata</Button>
                  <Button variant="secondary" className="h-14 text-[16px]" onClick={() => setAction({ kind: 'close', shift: s })}>Cerrar su caja</Button>
                </div>
              </article>
            ))}
          </section>
          <Button variant="secondary" className="h-14 text-[16px]" onClick={() => setCounting(true)}>Contar inventario</Button>
        </>
      )}
      <StockCount open={counting} onClose={() => setCounting(false)} onSaved={onChanged} />
      <Withdraw action={action?.kind === 'withdraw' ? action : null} onClose={() => setAction(null)} onDone={async () => { setAction(null); await load(); onChanged(); }} />
      <CloseOther action={action?.kind === 'close' ? action : null} onClose={() => setAction(null)} onDone={async () => { await load(); onChanged(); }} />
      <Reject action={action?.kind === 'reject' ? action : null} onClose={() => setAction(null)} onSubmit={(note) => decide((action as { request: BoardRequest }).request, false, note)} />
    </Modal>
  );
}

function Withdraw({ action, onClose, onDone }: { action: { shift: BoardShift } | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(crypto.randomUUID());
  useEffect(() => { if (action) { setAmount(0); setNote(''); ref.current = crypto.randomUUID(); } }, [action]);
  const shift = action?.shift;
  async function submit() {
    if (!shift) return;
    setBusy(true);
    const r = await bar.withdraw(shift.id, amount, ref.current, note);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    toast(`Retiraste ${money(amount)}. Ahora debería tener ${money(r.value.expected)}.`);
    await onDone();
  }
  return (
    <Modal open={!!shift} onClose={onClose} title={shift ? `Retirar de la caja de ${shift.name}` : ''}>
      {shift && (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <p className="text-[16px] text-muted">Debería tener <b className="num text-ink">{money(shift.expected)}</b>. Contá la plata que sacás y cargala: queda a tu nombre y {shift.name} la ve en su pantalla.</p>
          <Field label="Plata que retirás"><MoneyInput id="withdraw-amount" className="input h-16 text-2xl" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></Field>
          {amount > shift.expected && <p role="alert" className="rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2.5 text-[15px] font-semibold text-warn-ink">Es más de lo que debería haber en la caja. Revisá el monto.</p>}
          <Field label="Nota (opcional)"><input className="input h-12" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button type="submit" variant="primary" className="h-16 text-lg" loading={busy} disabled={amount < 1}>{amount > 0 ? `Retirar ${money(amount)}` : 'Retirar'}</Button>
        </form>
      )}
    </Modal>
  );
}

function CloseOther({ action, onClose, onDone }: { action: { shift: BoardShift } | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [counted, setCounted] = useState(0);
  const [note, setNote] = useState('');
  const [zeroOk, setZeroOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ expected: number; counted: number; difference: number } | null>(null);
  useEffect(() => { if (action) { setCounted(0); setNote(''); setZeroOk(false); setRes(null); } }, [action]);
  const shift = action?.shift;
  async function submit() {
    if (!shift) return;
    setBusy(true);
    const r = await bar.closeOther(shift.id, counted, note);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    setRes(r.value);
    await onDone();
  }
  return (
    <Modal open={!!shift} onClose={onClose} title={shift ? `Cerrar la caja de ${shift.name}` : ''}>
      {shift && (res ? (
        <div className="flex flex-col gap-3">
          <p role="status" className={`text-[22px] leading-tight font-bold ${res.difference === 0 ? 'text-ok-ink' : 'text-bad-ink'}`}>{res.difference === 0 ? 'La caja está justa.' : res.difference < 0 ? `Faltan ${money(-res.difference)}.` : `Sobran ${money(res.difference)}.`}</p>
          <p className="text-[16px] text-muted">Debía haber {money(res.expected)} y contaste {money(res.counted)}. Queda registrado como cerrada por vos.</p>
          <Button variant="primary" className="h-14" onClick={onClose}>Listo</Button>
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <p className="text-[16px] text-muted">Para cerrarla por {shift.name} (por ejemplo, si se fue sin cerrarla). Contá <b className="text-ink">toda</b> la plata de la caja.</p>
          <Field label="Plata contada"><MoneyInput id="close-other-cash" className="input h-16 text-2xl" value={counted} onChange={(e) => { setCounted(Number(e.target.value)); setZeroOk(false); }} /></Field>
          {counted === 0 && (
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2 text-[16px] font-semibold text-warn-ink">
              <input type="checkbox" className="size-5 shrink-0" checked={zeroOk} onChange={(e) => setZeroOk(e.target.checked)} />
              <span>Conté y no hay plata ($0).</span>
            </label>
          )}
          <Field label="Nota (opcional)"><input className="input h-12" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button type="submit" variant="primary" className="h-16 text-lg" loading={busy} disabled={counted === 0 && !zeroOk}>Cerrar caja</Button>
        </form>
      ))}
    </Modal>
  );
}

function Reject({ action, onClose, onSubmit }: { action: { request: BoardRequest } | null; onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (action) setNote(''); }, [action]);
  return (
    <Modal open={!!action} onClose={onClose} title="Rechazar el pedido">
      {action && (
        <form className="flex flex-col gap-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSubmit(note); } finally { setBusy(false); } }}>
          <p className="text-[16px] text-muted">La venta de {action.request.who} queda cobrada. Podés dejarle una nota para que sepa por qué.</p>
          <Field label="Nota (opcional)"><input autoFocus className="input h-12" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button type="submit" variant="primary" className="h-14" loading={busy}>Rechazar pedido</Button>
        </form>
      )}
    </Modal>
  );
}
