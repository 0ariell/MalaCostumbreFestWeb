import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { transactions, type TxFilters } from '@/lib/data/supabase/transactions';
import { dateTime, money } from '@/lib/domain/money';
import {
  METHOD_LABEL, RECON_LABEL, STATE_LABEL, reconHealth,
  type MpPayment, type ReconState, type ReconStatus, type TxRow, type TxScope, type TxState, type TxTotals,
} from '@/lib/domain/transactions';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Badge, EmptyState, Field, ListBox, Modal, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { PageHeader, SectionSkeleton } from './shared';

const PERIODS = [
  { id: '24h', label: 'Últimas 24 horas', ms: 864e5 },
  { id: '3d', label: 'Últimos 3 días', ms: 3 * 864e5 },
  { id: '7d', label: 'Últimos 7 días', ms: 7 * 864e5 },
  { id: 'todo', label: 'Todo', ms: 0 },
] as const;
const RECON_FILTERS: { id: ReconState | ''; label: string }[] = [
  { id: '', label: 'Todas' }, { id: 'sin_conciliar', label: 'Sin conciliar' }, { id: 'error', label: 'Con error' },
  { id: 'conciliada', label: 'Conciliadas' }, { id: 'manual', label: 'A mano' }, { id: 'no_aplica', label: 'No aplica' },
];
const METHODS: Record<TxScope, string[]> = { entradas: ['mp', 'transferencia', 'gratis', 'beneficio', 'efectivo'], barra: ['efectivo', 'transferencia', 'saldo'] };
const PAGE = 100;

const stateTone: Record<TxState, 'ok' | 'neutral' | 'warn'> = { verificada: 'ok', pendiente: 'neutral', vencida: 'neutral', devuelta: 'warn', anulada: 'neutral' };
const reconTone: Record<ReconState, 'ok' | 'warn' | 'bad' | 'vio' | 'neutral'> = { conciliada: 'ok', sin_conciliar: 'warn', error: 'bad', manual: 'vio', no_aplica: 'neutral' };

function ago(iso: string, now: number) {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return min < 1 ? 'recién' : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

/**
 * Transacciones (dueños): todo lo que se cobró, en dos secciones (Entradas y Barra). Cada una tiene dos estados:
 * "Verificada" (el sistema la registró) y la conciliación con Mercado Pago (Conciliada / Sin conciliar / Error en conciliación).
 * La conciliación corre sola cada 10 minutos; acá se ve cómo le fue y se puede pedir ahora.
 */
export default function Transacciones() {
  const [scope, setScope] = useState<TxScope>('barra');
  const [recon, setRecon] = useState<ReconState | ''>('');
  const [method, setMethod] = useState('');
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('24h');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [rows, setRows] = useState<TxRow[] | null>(null);
  const [totals, setTotals] = useState<TxTotals | null>(null);
  const [status, setStatus] = useState<ReconStatus | null>(null);
  const [unmatched, setUnmatched] = useState<MpPayment[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [openId, setOpenId] = useState<string | null>(null);
  const [linking, setLinking] = useState<TxRow | null>(null);
  const [accepting, setAccepting] = useState<TxRow | null>(null);
  const [ignoring, setIgnoring] = useState<MpPayment | null>(null);

  // El texto de búsqueda se manda recién cuando se deja de escribir.
  useEffect(() => { const id = setTimeout(() => setQuery(q), 300); return () => clearTimeout(id); }, [q]);
  useEffect(() => { setLimit(PAGE); setOpenId(null); }, [scope, recon, method, period, query]);

  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    // El período se calcula en cada pedido: "últimas 24 horas" siempre es hasta ahora.
    const span = PERIODS.find((x) => x.id === period)!.ms;
    const filters: TxFilters = { recon: recon || null, method: method || null, q: query, from: span ? new Date(Date.now() - span).toISOString() : null, limit };
    const [list, st, loose] = await Promise.all([transactions.overview(scope, filters), transactions.status(), transactions.unmatched()]);
    if (mine !== request.current) return;
    if (list.ok) { setRows(list.value.rows); setTotals(list.value.totals); setError(''); } else setError(list.error);
    if (st.ok) setStatus(st.value);
    if (loose.ok) setUnmatched(loose.value);
    setNow(Date.now());
  }, [scope, recon, method, query, period, limit]);
  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30_000);
    return () => clearInterval(id);
  }, [load]);

  async function reconcileNow() {
    setBusy(true);
    const r = await transactions.reconcileNow(period === '7d' ? 7 : period === 'todo' ? 30 : 3);
    setBusy(false);
    if (!r.ok) { toast(r.error, 'bad'); await load(); return; }
    toast(`Listo: ${r.value.fetched} pagos revisados, ${r.value.matched} conciliadas${r.value.errors ? `, ${r.value.errors} con error` : ''}.`);
    await load();
  }

  const health = status ? reconHealth(status, now) : null;
  const unmatchedValue = unmatched.reduce((a, p) => a + p.amount, 0);

  return (
    <>
      <PageHeader title="Transacciones">
        <Button variant="primary" loading={busy} onClick={() => void reconcileNow()}>Conciliar ahora</Button>
      </PageHeader>

      {health && (
        <p role={health.tone === 'ok' ? 'status' : 'alert'} className={`mb-5 flex items-start gap-2.5 rounded-[var(--radius-ctl)] px-4 py-2.5 text-[14px] font-medium ${health.tone === 'ok' ? 'bg-ok/12 text-ok-ink' : health.tone === 'warn' ? 'bg-warn/14 text-warn-ink' : 'bg-bad/12 text-bad-ink'}`}>
          <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${health.tone === 'ok' ? 'bg-ok' : health.tone === 'warn' ? 'bg-warn' : 'bg-bad'}`} />
          <span>{health.text} <span className="font-normal opacity-80">Se concilia sola cada 10 minutos.</span></span>
        </p>
      )}

      <div role="tablist" aria-label="Sección" className="mb-5 inline-flex rounded-[var(--radius-ctl)] border border-line-strong p-1">
        {(['barra', 'entradas'] as const).map((s) => (
          <button key={s} id={`tab-${s}`} type="button" role="tab" aria-selected={scope === s} aria-controls="tx-panel" onClick={() => { setScope(s); setMethod(''); }}
            className={`min-h-10 cursor-pointer rounded-[8px] px-5 text-[15px] font-semibold ${scope === s ? 'bg-chrome text-on-chrome' : 'text-muted hover:text-ink'}`}>{s === 'barra' ? 'Barra' : 'Entradas'}</button>
        ))}
      </div>

      <div id="tx-panel" role="tabpanel" aria-labelledby={`tab-${scope}`}>
        {error && !rows && <ErrorState title="No pudimos cargar las transacciones." message={error} retry={() => void load()} />}
        {!rows && !error && <SectionSkeleton />}
        {totals && rows && (
          <>
            <StatGrid>
              <Stat label="Verificado" value={money(totals.total)} sub={`${totals.count} ${totals.count === 1 ? 'transacción' : 'transacciones'}${totals.notApplicableCount ? ` · ${totals.notApplicableCount} no se concilian (efectivo, saldo, gratis)` : ''}`} />
              <Stat label="Conciliado" value={money(totals.reconciled)} tone={totals.reconciledCount ? 'ok' : undefined} sub={`${totals.reconciledCount} con su pago en Mercado Pago${totals.fees ? ` · comisión ${money(totals.fees)}` : ''}`} />
              <Stat label="Sin conciliar" value={money(totals.unreconciled)} tone={totals.unreconciledCount ? 'warn' : undefined} sub={totals.unreconciledCount ? `${totals.unreconciledCount} esperando el pago` : 'Nada esperando'} />
              <Stat label="Con error" value={money(totals.error)} tone={totals.errorCount ? 'warn' : undefined} sub={totals.errorCount ? `${totals.errorCount} sin pago en Mercado Pago` : 'Sin errores'} />
            </StatGrid>

            <form role="search" className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]" onSubmit={(e) => e.preventDefault()}>
              <Field label="Buscar"><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={scope === 'barra' ? 'Barman, producto o número de pago' : 'Nombre, mail, DNI, código o número de pago'} /></Field>
              <Field label="Conciliación"><select className="input" value={recon} onChange={(e) => setRecon(e.target.value as ReconState | '')}>{RECON_FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></Field>
              <Field label="Medio de pago"><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Todos</option>{METHODS[scope].map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select></Field>
              <Field label="Período"><select className="input" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>{PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>
            </form>

            <section aria-labelledby="tx-list" className="mt-6">
              <SectionLabel id="tx-list">{scope === 'barra' ? 'Ventas de barra' : 'Compras de entradas'} · {totals.rows}</SectionLabel>
              {rows.length === 0 ? (
                <EmptyState title="No hay transacciones con esos filtros">{recon || method || query ? 'Probá sacar algún filtro.' : scope === 'barra' ? 'Las ventas de barra aparecen acá apenas se cargan.' : 'Las compras aparecen acá apenas se pagan.'}</EmptyState>
              ) : (
                <ListBox className="!px-0 sm:!px-0">
                  <ul>
                    {rows.map((r) => <TxItem key={r.id} r={r} scope={scope} now={now} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} onLink={() => setLinking(r)} onAccept={() => setAccepting(r)} />)}
                  </ul>
                </ListBox>
              )}
              {rows.length >= limit && <div className="mt-3 flex justify-center"><Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Ver más</Button></div>}
            </section>
          </>
        )}

        {rows && (
          <section aria-labelledby="tx-loose" className="mt-10">
            <SectionLabel id="tx-loose">Pagos en Mercado Pago sin transacción{unmatched.length ? ` · ${unmatched.length} · ${money(unmatchedValue)}` : ''}</SectionLabel>
            {unmatched.length === 0 ? (
              <ListBox><p className="py-5 text-[15px] text-muted">Todo lo que entró a Mercado Pago en los últimos 7 días tiene su transacción.</p></ListBox>
            ) : (
              <>
                <p className="mb-2 text-[14px] text-muted">Entró plata que nadie cargó: puede ser una venta de barra cargada como efectivo, una venta sin cargar, o plata que no es de la fiesta.</p>
                <ListBox className="!px-0 sm:!px-0">
                  <ul>
                    {unmatched.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-b-0">
                        <span className="min-w-0 text-[15px]"><b className="num font-semibold">{money(p.amount)}</b> · {p.payer ?? 'Sin nombre'}<span className="block text-[13px] text-muted">{dateTime(p.at)} · {ago(p.at, now)} · pago {p.id}{p.method ? ` · ${p.method}` : ''}</span></span>
                        <Button size="sm" variant="ghost" onClick={() => setIgnoring(p)}>No es de la fiesta</Button>
                      </li>
                    ))}
                  </ul>
                </ListBox>
              </>
            )}
          </section>
        )}
      </div>

      <LinkModal row={linking} scope={scope} payments={unmatched} onClose={() => setLinking(null)} onDone={async () => { setLinking(null); await load(); }} />
      <NoteModal
        open={!!accepting} onClose={() => setAccepting(null)} title="Dar por buena sin pago de Mercado Pago" submit="Dar por buena"
        text={accepting ? `La transacción de ${accepting.who} por ${money(accepting.amount)} queda como "Verificada a mano". Escribí por qué: por ejemplo, la plata entró a otra cuenta.` : ''}
        onSubmit={async (note) => { const r = await transactions.accept(scope === 'barra' ? 'barra' : 'orden', accepting!.id, note); if (!r.ok) return toast(r.error, 'bad'); toast('Listo: quedó verificada a mano.'); setAccepting(null); await load(); }}
      />
      <NoteModal
        open={!!ignoring} onClose={() => setIgnoring(null)} title="Descartar este pago" submit="Descartar"
        text={ignoring ? `El pago de ${money(ignoring.amount)} de ${ignoring.payer ?? 'alguien'} deja de aparecer acá. Escribí por qué (por ejemplo, "me lo mandó un amigo").` : ''}
        onSubmit={async (note) => { const r = await transactions.ignorePayment(ignoring!.id, note); if (!r.ok) return toast(r.error, 'bad'); toast('Pago descartado.'); setIgnoring(null); await load(); }}
      />
    </>
  );
}

function TxItem({ r, scope, now, open, onToggle, onLink, onAccept }: { r: TxRow; scope: TxScope; now: number; open: boolean; onToggle: () => void; onLink: () => void; onAccept: () => void }) {
  const canAct = r.state === 'verificada' && (r.recon === 'sin_conciliar' || r.recon === 'error');
  const voided = r.state === 'anulada' || r.state === 'vencida';
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full cursor-pointer flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3.5 text-left transition-colors hover:bg-surface-2">
        <span className="min-w-0 flex-1 basis-56">
          <span className="block truncate text-[15px] font-semibold">{r.who}</span>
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
              <Button variant="ghost" onClick={onAccept}>Dar por buena sin pago</Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Fig({ label, value }: { label: string; value?: string | number | null }) {
  if (value === null || value === undefined || value === '') return null;
  return <div className="min-w-0"><dt className="text-[13px] text-muted">{label}</dt><dd className="break-words text-[15px] font-medium">{value}</dd></div>;
}

/** Elegir con qué pago de Mercado Pago se concilia una transacción (los más parecidos primero). */
function LinkModal({ row, scope, payments, onClose, onDone }: { row: TxRow | null; scope: TxScope; payments: MpPayment[]; onClose: () => void; onDone: () => Promise<void> }) {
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

function NoteModal({ open, onClose, title, text, submit, onSubmit }: { open: boolean; onClose: () => void; title: string; text: string; submit: string; onSubmit: (note: string) => Promise<void> }) {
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
