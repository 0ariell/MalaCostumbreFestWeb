import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { transactions, type TxFilters } from '@/lib/data/supabase/transactions';
import { downloadCsv } from '@/lib/csv';
import { dateTime, money, pct } from '@/lib/domain/money';
import { netOf, type Bucket, type TxSummary } from '@/lib/domain/insights';
import { METHOD_LABEL, RECON_LABEL, STATE_LABEL, mergeMethods, mergeRows, transferAmount, transferTotals, type MpPayment, type ReconState, type ScopedRow, type TxRow, type TxScope, type TxState } from '@/lib/domain/transactions';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Badge, Card, CardTitle, EmptyState, Field, ListBox, Modal, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { RankBars, type RankRow } from '../../Charts';
import { SectionSkeleton } from '../shared';
import { useLiveRefresh } from '@/lib/realtime/changes';

export const PAGE = 100;
/** Lo que mueve plata: entradas, pagos de Mercado Pago, conciliación y barra. */
export const TX_TABLES = ['orders', 'mp_payments', 'recon_items', 'bar_sales', 'wallet_txns', 'bar_withdrawals'];
export const stateTone: Record<TxState, 'ok' | 'neutral' | 'warn'> = { verificada: 'ok', pendiente: 'neutral', vencida: 'neutral', devuelta: 'warn', anulada: 'neutral' };
export const reconTone: Record<ReconState, 'ok' | 'warn' | 'bad' | 'vio' | 'neutral'> = { conciliada: 'ok', sin_conciliar: 'warn', error: 'bad', manual: 'vio', no_aplica: 'neutral' };
export function ago(iso: string, now: number) {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return min < 1 ? 'recién' : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}
export function TxItem({ r, scope, now, open, onToggle, onLink, onAccept, tag }: { r: TxRow; scope: TxScope; now: number; open: boolean; onToggle: () => void; onLink?: () => void; onAccept?: () => void; tag?: string }) {
  const canAct = !!onLink && r.state === 'verificada' && (r.recon === 'sin_conciliar' || r.recon === 'error');
  const voided = r.state === 'anulada' || r.state === 'vencida';
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full cursor-pointer flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3.5 text-left transition-colors hover:bg-surface-2">
        <span className="min-w-0 flex-1 basis-56">
          <span className="flex min-w-0 items-center gap-2"><span className="truncate text-[15px] font-semibold">{r.who}</span>{tag && <Badge tone={scope === 'barra' ? 'vio' : 'neutral'}>{tag}</Badge>}</span>
          <span className="block truncate text-[14px] text-muted">{r.detail || '—'}</span>
          <span className="mt-0.5 block text-[13px] text-faint">{dateTime(r.at)} · {METHOD_LABEL[r.method] ?? r.method}</span>
        </span>
        <span className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
          <b className={`num text-[17px] ${voided ? 'line-through opacity-60' : ''}`}>{money(r.amount)}</b>
          <span className="flex flex-wrap gap-1.5 sm:justify-end">
            <Badge tone={stateTone[r.state]}>{STATE_LABEL[r.state]}</Badge>
            {!voided && <Badge tone={reconTone[r.recon]}>{RECON_LABEL[r.recon]}</Badge>}
          </span>
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-line bg-surface-2/50 px-4 py-4">
          {r.note && <p className={`rounded-[var(--radius-ctl)] px-3 py-2 text-[14px] font-medium ${r.recon === 'error' ? 'bg-bad/12 text-bad-ink' : 'bg-surface text-ink'}`}>{r.note}</p>}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            {scope === 'entradas' ? (
              <>
                <Fig label="Mail" value={r.extra.email} /><Fig label="DNI" value={r.extra.dni} /><Fig label="Código" value={r.extra.codigo} />
                <Fig label="Estado de la compra" value={r.extra.estado_compra} />
              </>
            ) : (
              <>
                <Fig label="Barra" value={r.extra.barra} />
                <Fig label="Efectivo" value={r.extra.efectivo ? money(r.extra.efectivo) : null} /><Fig label="Transferencia" value={r.extra.transferencia ? money(r.extra.transferencia) : null} />
                <Fig label="Saldo de consumición" value={r.extra.saldo ? money(r.extra.saldo) : null} /><Fig label="Beneficio" value={r.extra.beneficio ? money(r.extra.beneficio) : null} />
                <Fig label="Motivo de la anulación" value={r.extra.motivo_anulacion} />
              </>
            )}
          </dl>
          {r.mp ? (
            <div className="rounded-[var(--radius-ctl)] border border-line bg-surface px-3 py-2.5">
              <h3 className="mb-1.5 text-[13px] font-semibold text-muted">Pago en Mercado Pago</h3>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
                <Fig label="Número" value={r.paymentId} /><Fig label="Monto" value={money(r.mp.amount)} />
                <Fig label="Comisión" value={r.mp.fee ? money(r.mp.fee) : null} /><Fig label="Neto" value={r.mp.net == null ? null : money(r.mp.net)} />
                <Fig label="Pagador" value={r.mp.payer} /><Fig label="Medio" value={r.mp.method} />
                <Fig label="Acreditado" value={r.mp.at ? `${dateTime(r.mp.at)} · ${ago(r.mp.at, now)}` : null} />
              </dl>
            </div>
          ) : r.recon !== 'no_aplica' && !voided && <p className="text-[14px] text-muted">{r.recon === 'error' ? 'Mercado Pago no tiene un pago para esta transacción.' : 'Todavía no se buscó su pago en Mercado Pago.'}</p>}
          {canAct && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={onLink}>Conciliar con un pago de Mercado Pago</Button>
              <Button variant="ghost" onClick={onAccept!}>Dar por buena sin pago</Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
/**
 * "Todo" y "Transferencias": entradas y barra juntas, con el detalle separado por sección.
 * Para conciliar a mano o devolver se entra a la pestaña de cada sección.
 */
export function Together({ kind, span, now }: { kind: 'todo' | 'transferencias'; span: () => { from: string | null; to: string | null; bucket: Bucket }; now: number }) {
  const [sums, setSums] = useState<{ entradas: TxSummary; barra: TxSummary } | null>(null);
  const [rows, setRows] = useState<ScopedRow[] | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    const p = span();
    const method = kind === 'transferencias' ? 'transferencia' : null;
    const f: TxFilters = { from: p.from, to: p.to, method, limit: 1000 };
    const [se, sb, le, lb] = await Promise.all([
      transactions.summary('entradas', p.from, p.to, p.bucket), transactions.summary('barra', p.from, p.to, p.bucket),
      transactions.overview('entradas', f), transactions.overview('barra', f),
    ]);
    if (mine !== request.current) return;
    const bad = [se, sb, le, lb].find((r) => !r.ok);
    if (bad && !bad.ok) { setError(bad.error); return; }
    if (se.ok && sb.ok) setSums({ entradas: se.value, barra: sb.value });
    if (le.ok && lb.ok) setRows(mergeRows(le.value.rows, lb.value.rows));
    setError('');
  }, [kind, span]);
  useEffect(() => { setRows(null); setSums(null); setLimit(PAGE); void load(); }, [load]);
  useLiveRefresh(TX_TABLES, () => { void load(); }, 30_000);

  function exportCsv() {
    if (!rows) return;
    downloadCsv(`${kind}-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Fecha', 'Sección', 'Quién', 'Detalle', 'Medio', kind === 'transferencias' ? 'Transferencia' : 'Monto', 'Estado', 'Conciliación'],
      ...rows.map((x) => [dateTime(x.row.at), x.scope === 'barra' ? 'Barra' : 'Entradas', x.row.who, x.row.detail, METHOD_LABEL[x.row.method] ?? x.row.method,
        kind === 'transferencias' ? transferAmount(x) : x.row.amount, STATE_LABEL[x.row.state], RECON_LABEL[x.row.recon]]),
    ]);
  }

  if (error && !rows) return <ErrorState title="No pudimos cargar las transacciones." message={error} retry={() => void load()} />;
  if (!sums || !rows) return <SectionSkeleton />;
  const e = sums.entradas, b = sums.barra;
  const t = transferTotals(rows);
  const shown = rows.slice(0, limit);
  const sectionRows: RankRow[] = kind === 'todo'
    ? [{ key: 'entradas', label: 'Entradas', value: e.gross, display: money(e.gross), sub: `${e.count} ${e.count === 1 ? 'compra' : 'compras'}` },
       { key: 'barra', label: 'Barra', value: b.gross, display: money(b.gross), sub: `${b.count} ${b.count === 1 ? 'venta' : 'ventas'}` }]
    : [{ key: 'entradas', label: 'Entradas', value: t.entradas.amount, display: money(t.entradas.amount), sub: `${t.entradas.count} ${t.entradas.count === 1 ? 'transferencia' : 'transferencias'}` },
       { key: 'barra', label: 'Barra', value: t.barra.amount, display: money(t.barra.amount), sub: `${t.barra.count} ${t.barra.count === 1 ? 'venta' : 'ventas'} con transferencia` }];
  return (
    <>
      {kind === 'todo' ? (
        <StatGrid>
          <Stat label="Cobrado en total" value={money(e.gross + b.gross)} sub={`Entradas ${money(e.gross)} · Barra ${money(b.gross)}`} />
          <Stat label="Neto estimado" value={money(netOf(e) + netOf(b))} sub={e.mpFees + b.mpFees ? `Después de ${money(e.mpFees + b.mpFees)} de comisión de Mercado Pago` : 'Sin comisiones de Mercado Pago'} />
          <Stat label="Devuelto o anulado" value={money(e.refunded + b.refunded)} tone={e.refundedCount + b.refundedCount ? 'warn' : undefined} sub={e.refundedCount + b.refundedCount ? `${e.refundedCount} ${e.refundedCount === 1 ? 'compra' : 'compras'} · ${b.refundedCount} ${b.refundedCount === 1 ? 'venta' : 'ventas'}` : 'Nada'} />
        </StatGrid>
      ) : (
        <StatGrid>
          <Stat label="Transferencias cobradas" value={money(t.total)} sub={`${t.count} en total`} />
          <Stat label="De entradas" value={money(t.entradas.amount)} sub={`${t.entradas.count} ${t.entradas.count === 1 ? 'compra' : 'compras'}`} />
          <Stat label="De la barra" value={money(t.barra.amount)} sub={`${t.barra.count} ${t.barra.count === 1 ? 'venta' : 'ventas'}`} />
          {t.pending.count > 0 && <Stat label="Por confirmar" value={money(t.pending.amount)} tone="warn" sub={`${t.pending.count} de entradas: revisá el banco en Todas las ventas`} href="/panel/ventas" />}
        </StatGrid>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section">
          <CardTitle>{kind === 'todo' ? 'Entradas y barra' : 'Transferencias por sección'}</CardTitle>
          <RankBars label={kind === 'todo' ? 'Cobrado por sección' : 'Transferencias por sección'} rows={sectionRows} />
        </Card>
        {kind === 'todo' ? (
          <Card as="section">
            <CardTitle>Medios de pago (las dos juntas)</CardTitle>
            <RankBars label="Medios de pago" rows={mergeMethods(e.methods, b.methods).map((m, _i, all) => ({ key: m.name, label: METHOD_LABEL[m.name] ?? m.name, value: m.amount, display: money(m.amount), sub: `${pct(m.amount, all.reduce((a, x) => a + x.amount, 0))}% · ${m.count}` }))} />
          </Card>
        ) : (
          <Card as="section">
            <CardTitle>Para comparar con el banco</CardTitle>
            <p className="text-[15px] text-muted">La suma de transferencias de entradas y barra del período tiene que coincidir con lo que entró a la cuenta. En la barra cuenta solo lo pagado por transferencia (si una parte se pagó con saldo, esa parte no).</p>
            <p className="mt-3 text-[15px]">Total del período: <b className="num">{money(t.total)}</b></p>
          </Card>
        )}
      </div>

      <section aria-labelledby="tx-together" className="scroll-mt-24">
        <SectionLabel id="tx-together" right={<span className="flex items-center gap-3"><span className="num">{rows.length} {rows.length === 1 ? 'resultado' : 'resultados'}</span><button type="button" className="cursor-pointer underline underline-offset-4" onClick={exportCsv}>Descargar</button></span>}>
          {kind === 'todo' ? 'Entradas y barra' : 'Transferencias de entradas y barra'}
        </SectionLabel>
        {rows.length === 0 ? (
          <EmptyState title={kind === 'todo' ? 'Todavía no hay transacciones en este período' : 'No hay transferencias en este período'}>Probá con otro período.</EmptyState>
        ) : (
          <ListBox className="!px-0 sm:!px-0">
            <ul>
              {shown.map((x) => (
                <TxItem key={`${x.scope}-${x.row.id}`} r={kind === 'transferencias' && x.scope === 'barra' ? { ...x.row, amount: transferAmount(x) } : x.row} scope={x.scope} now={now}
                  tag={x.scope === 'barra' ? 'Barra' : 'Entradas'} open={openId === `${x.scope}-${x.row.id}`} onToggle={() => setOpenId(openId === `${x.scope}-${x.row.id}` ? null : `${x.scope}-${x.row.id}`)} />
              ))}
            </ul>
          </ListBox>
        )}
        {rows.length > limit && <div className="mt-3 flex justify-center"><Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Ver más</Button></div>}
        <p className="mt-2 text-[13px] text-muted">Para conciliar a mano una transacción, abrila en su pestaña (Entradas o Barra).</p>
      </section>
    </>
  );
}
export function Fig({ label, value }: { label: string; value?: string | number | null }) {
  if (value === null || value === undefined || value === '') return null;
  return <div className="min-w-0"><dt className="text-[13px] text-muted">{label}</dt><dd className="break-words text-[15px] font-medium">{value}</dd></div>;
}
/** Elegir con qué pago de Mercado Pago se concilia una transacción (los más parecidos primero). */
export function LinkModal({ row, scope, payments, onClose, onDone }: { row: TxRow | null; scope: TxScope; payments: MpPayment[]; onClose: () => void; onDone: () => Promise<void> }) {
  const [pick, setPick] = useState<string>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (row) { setPick(''); setNote(''); } }, [row]);
  const sorted = useMemo(() => row ? [...payments].sort((a, b) => Math.abs(a.amount - row.amount) - Math.abs(b.amount - row.amount) || Math.abs(new Date(a.at).getTime() - new Date(row.at).getTime()) - Math.abs(new Date(b.at).getTime() - new Date(row.at).getTime())) : [], [payments, row]);
  const chosen = sorted.find((p) => p.id === pick);
  const differs = !!row && !!chosen && chosen.amount !== row.amount;
  async function submit() {
    if (!row || !pick) return;
    setBusy(true);
    const r = await transactions.link(scope === 'barra' ? 'barra' : 'orden', row.id, pick, note);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    toast(differs ? 'Listo: quedó verificada a mano (el monto no coincide).' : 'Listo: conciliada.');
    await onDone();
  }
  return (
    <Modal open={!!row} onClose={onClose} title="Conciliar con un pago de Mercado Pago">
      {row && (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <p className="text-[15px] text-muted">{row.who} · <b className="num text-ink">{money(row.amount)}</b> · {dateTime(row.at)}. Elegí el pago que le corresponde:</p>
          {sorted.length === 0 ? <p className="rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-3 text-[15px]">No hay pagos sueltos en Mercado Pago. Si la plata todavía no llegó, esperá un rato y probá "Conciliar ahora".</p> : (
            <ul className="max-h-[40dvh] overflow-y-auto rounded-[var(--radius-ctl)] border border-line">
              {sorted.map((p) => (
                <li key={p.id} className="border-b border-line last:border-b-0">
                  <label className={`flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2 ${pick === p.id ? 'bg-chrome/10' : ''}`}>
                    <input type="radio" name="mp-pay" className="size-5 shrink-0 accent-violet" checked={pick === p.id} onChange={() => setPick(p.id)} />
                    <span className="min-w-0 text-[15px]"><b className="num">{money(p.amount)}</b>{p.amount === row.amount && <span className="ml-1.5"><Badge tone="ok">Mismo monto</Badge></span>} · {p.payer ?? 'Sin nombre'}<span className="block text-[13px] text-muted">{dateTime(p.at)} · pago {p.id}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {differs && <Field label="Nota (obligatoria: el monto no coincide)"><input className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" loading={busy} disabled={!pick || (differs && note.trim().length < 3)}>Conciliar</Button></div>
        </form>
      )}
    </Modal>
  );
}
export function NoteModal({ open, onClose, title, text, submit, onSubmit }: { open: boolean; onClose: () => void; title: string; text: string; submit: string; onSubmit: (note: string) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setNote(''); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form className="flex flex-col gap-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSubmit(note); } finally { setBusy(false); } }}>
        <p className="text-[15px] text-muted">{text}</p>
        <Field label="Nota"><input autoFocus className="input" value={note} maxLength={160} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" loading={busy} disabled={note.trim().length < 3}>{submit}</Button></div>
      </form>
    </Modal>
  );
}
