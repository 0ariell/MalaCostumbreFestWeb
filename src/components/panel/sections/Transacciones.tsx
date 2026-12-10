import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { transactions, type TxFilters } from '@/lib/data/supabase/transactions';
import { useEventDate } from '@/lib/data/refs';
import { downloadCsv } from '@/lib/csv';
import { compactMoney, dateTime, money, pct } from '@/lib/domain/money';
import { BUCKET_NOUN, averageOf, bucketLabel, defaultPeriod, fillSeries, netOf, peakOf, periods, type TxSummary } from '@/lib/domain/insights';
import { METHOD_LABEL, RECON_LABEL, STATE_LABEL, reconHealth, type MpPayment, type ReconState, type ReconStatus, type TxRow, type TxScope, type TxTotals } from '@/lib/domain/transactions';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Icon } from '@/components/ui/Icon';
import { ActionCard, ActionList, Badge, Card, CardTitle, EmptyState, Field, ListBox, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { RankBars, Segmented, TimeChart, type RankRow } from '../Charts';
import { PageHeader, SectionSkeleton } from './shared';
import { useLiveRefresh } from '@/lib/realtime/changes';
import { OutsideSales } from './OutsideSales';
import { PAGE, TX_TABLES, ago, TxItem, Together, LinkModal, NoteModal } from './transacciones/Partes';

const RECON_ORDER: ReconState[] = ['sin_conciliar', 'error', 'conciliada', 'manual', 'no_aplica'];
const RECON_CHIP: Record<ReconState, string> = { sin_conciliar: 'Sin conciliar', error: 'Con error', conciliada: 'Conciliadas', manual: 'A mano', no_aplica: 'No aplica' };
const METHODS: Record<TxScope, string[]> = { entradas: ['mp', 'transferencia', 'gratis', 'beneficio', 'efectivo'], barra: ['efectivo', 'transferencia', 'saldo'] };
/** Pestañas: todo junto, cada sección y las transferencias de las dos. */
type View = TxScope | 'todo' | 'transferencias' | 'fuera';
const VIEWS: { id: View; label: string }[] = [{ id: 'todo', label: 'Todo' }, { id: 'entradas', label: 'Entradas' }, { id: 'barra', label: 'Barra' }, { id: 'fuera', label: 'Vendidas por fuera' }, { id: 'transferencias', label: 'Transferencias' }];

const reconBar: Record<ReconState, string> = { conciliada: 'bg-ok', sin_conciliar: 'bg-warn', error: 'bg-bad', manual: 'bg-violet', no_aplica: 'bg-faint/60' };
const reconCount = (t: TxTotals, r: ReconState) => ({ conciliada: t.reconciledCount, sin_conciliar: t.unreconciledCount, error: t.errorCount, manual: t.manualCount, no_aplica: t.notApplicableCount })[r];
const reconAmount = (t: TxTotals, r: ReconState) => ({ conciliada: t.reconciled, sin_conciliar: t.unreconciled, error: t.error, manual: t.manual, no_aplica: t.notApplicable })[r];


/**
 * Transacciones (dueños): la plata del período de un vistazo y cada cobro, en dos secciones (Entradas y Barra).
 * Arriba lo que hay que revisar; después cuánto entró (bruto, neto de Mercado Pago, promedio, devuelto),
 * cómo vino en el tiempo, de dónde (medio, tipo, pública / producto, barra, barman) y al final la lista.
 * Cada cobro tiene dos estados: "Verificada" (el sistema la registró) y la conciliación con Mercado Pago.
 * La conciliación corre sola cada 10 minutos; acá se ve cómo le fue y se puede pedir ahora.
 */
export default function Transacciones() {
  const eventDate = useEventDate();
  const periodList = useMemo(() => periods(eventDate), [eventDate]);
  const [period, setPeriod] = useState(() => defaultPeriod(periodList, '7d'));
  const [view, setView] = useState<View>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('seccion') === 'fuera' ? 'fuera' : (period === 'fiesta' ? 'barra' : 'entradas'));
  // Entradas y Barra tienen su vista completa; "Todo" y "Transferencias" juntan las dos.
  const single = view === 'entradas' || view === 'barra';
  const scope: TxScope = view === 'barra' ? 'barra' : 'entradas';
  const [recon, setRecon] = useState<ReconState | ''>('');
  const [method, setMethod] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [rows, setRows] = useState<TxRow[] | null>(null);
  const [totals, setTotals] = useState<TxTotals | null>(null);
  const [summary, setSummary] = useState<(TxSummary & { recon: TxTotals }) | null>(null);
  const [status, setStatus] = useState<ReconStatus | null>(null);
  const [unmatched, setUnmatched] = useState<MpPayment[]>([]);
  const [error, setError] = useState('');
  const [sumError, setSumError] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [openId, setOpenId] = useState<string | null>(null);
  const [linking, setLinking] = useState<TxRow | null>(null);
  const [accepting, setAccepting] = useState<TxRow | null>(null);
  const [ignoring, setIgnoring] = useState<MpPayment | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const looseRef = useRef<HTMLElement>(null);

  // El texto de búsqueda se manda recién cuando se deja de escribir.
  useEffect(() => { const id = setTimeout(() => setQuery(q), 300); return () => clearTimeout(id); }, [q]);
  useEffect(() => { setLimit(PAGE); setOpenId(null); }, [view, recon, method, period, query]);

  // El período se calcula en cada pedido: "últimas 24 horas" siempre es hasta ahora.
  const span = useCallback(() => periods(eventDate).find((x) => x.id === period) ?? periodList[0], [eventDate, period, periodList]);
  const filters = useCallback((extra: Partial<TxFilters> = {}): TxFilters => {
    const p = span();
    return { recon: recon || null, method: method || null, q: query, from: p.from, to: p.to, limit, ...extra };
  }, [span, recon, method, query, limit]);

  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    if (!single) {
      const st = await transactions.status();
      if (mine === request.current && st.ok) setStatus(st.value);
      setNow(Date.now());
      return;
    }
    const [list, st, loose] = await Promise.all([transactions.overview(scope, filters()), transactions.status(), transactions.unmatched()]);
    if (mine !== request.current) return;
    if (list.ok) { setRows(list.value.rows); setTotals(list.value.totals); setError(''); } else setError(list.error);
    if (st.ok) setStatus(st.value);
    if (loose.ok) setUnmatched(loose.value);
    setNow(Date.now());
  }, [scope, single, filters]);
  const sumRequest = useRef(0);
  const loadSummary = useCallback(async () => {
    const mine = ++sumRequest.current;
    if (!single) return;
    const p = span();
    const r = await transactions.summary(scope, p.from, p.to, p.bucket);
    if (mine !== sumRequest.current) return;
    if (r.ok) { setSummary(r.value); setSumError(''); } else setSumError(r.error);
  }, [scope, single, span]);
  useEffect(() => { setRows(null); void load(); }, [load]);
  useEffect(() => { setSummary(null); setSumError(''); void loadSummary(); }, [loadSummary]);
  useLiveRefresh(TX_TABLES, () => { void load(); void loadSummary(); }, 30_000);
  const reload = async () => { await Promise.all([load(), loadSummary()]); };

  async function reconcileNow() {
    setBusy(true);
    const r = await transactions.reconcileNow(period === '30d' || period === 'todo' ? 30 : period === '7d' ? 7 : 3);
    setBusy(false);
    if (!r.ok) { toast(r.error, 'bad'); await reload(); return; }
    toast(`Listo: ${r.value.fetched} pagos revisados, ${r.value.matched} conciliadas${r.value.errors ? `, ${r.value.errors} con error` : ''}.`);
    await reload();
  }

  /** Descarga lo que se ve (con los filtros puestos), todas las páginas. */
  async function exportCsv() {
    setExporting(true);
    const all: TxRow[] = [];
    for (let offset = 0; offset < 10_000; offset += 500) {
      const r = await transactions.overview(scope, filters({ limit: 500, offset }));
      if (!r.ok) { setExporting(false); toast(r.error, 'bad'); return; }
      all.push(...r.value.rows);
      if (r.value.rows.length < 500) break;
    }
    setExporting(false);
    const head = ['Fecha', scope === 'barra' ? 'Barman' : 'Comprador', 'Detalle', 'Medio', 'Monto', 'Estado', 'Conciliación', 'Pago MP', 'Comisión MP', 'Neto MP',
      ...(scope === 'barra' ? ['Barra', 'Efectivo', 'Transferencia', 'Saldo', 'Beneficio', 'Motivo anulación'] : ['Mail', 'DNI', 'Código'])];
    downloadCsv(`transacciones-${scope}-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...all.map((r) => [
      dateTime(r.at), r.who, r.detail, METHOD_LABEL[r.method] ?? r.method, r.amount, STATE_LABEL[r.state], RECON_LABEL[r.recon], r.paymentId ?? '', r.mp?.fee ?? '', r.mp?.net ?? '',
      ...(scope === 'barra'
        ? [r.extra.barra ?? '', r.extra.efectivo ?? 0, r.extra.transferencia ?? 0, r.extra.saldo ?? 0, r.extra.beneficio ?? 0, r.extra.motivo_anulacion ?? '']
        : [r.extra.email ?? '', r.extra.dni ?? '', r.extra.codigo ?? '']),
    ])]);
    toast(`Descargadas ${all.length} transacciones.`);
  }

  const focusList = (r: ReconState) => { setRecon(r); requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };

  const health = status ? reconHealth(status, now) : null;
  const unmatchedValue = unmatched.reduce((a, p) => a + p.amount, 0);
  const p = span();
  const rt = summary?.recon;
  const pending = rt ? [
    rt.errorCount > 0 && { key: 'error', title: `${rt.errorCount} con error en la conciliación`, detail: `${money(rt.error)} sin su pago en Mercado Pago. Unilos a un pago o dalos por buenos.`, onClick: () => focusList('error') },
    rt.unreconciledCount > 0 && { key: 'sin', title: `${rt.unreconciledCount} esperando su pago`, detail: `${money(rt.unreconciled)} todavía sin conciliar.`, onClick: () => focusList('sin_conciliar') },
    unmatched.length > 0 && { key: 'loose', title: `${unmatched.length} ${unmatched.length === 1 ? 'pago' : 'pagos'} en Mercado Pago sin transacción`, detail: `${money(unmatchedValue)} que entraron y nadie cargó.`, onClick: () => looseRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) },
  ].filter(Boolean) as { key: string; title: string; detail: string; onClick: () => void }[] : [];

  const series = summary ? fillSeries(summary.series, p.bucket, (t) => ({ t, amount: 0, count: 0 }), p.from, p.to, now) : [];
  const peak = peakOf(series, (x) => x.amount);
  const noun = scope === 'barra' ? { one: 'venta', many: 'ventas' } : { one: 'compra', many: 'compras' };

  return (
    <>
      <PageHeader title="Transacciones" description={view === 'fuera' ? 'Mesas vendidas por otros medios, con la compra bloqueada en la web.' : undefined}>
        {single && <Button variant="secondary" loading={exporting} onClick={() => void exportCsv()}><Icon name="download" size={18} /> Descargar</Button>}
        {view !== 'fuera' && <Button variant="primary" loading={busy} onClick={() => void reconcileNow()}>Conciliar ahora</Button>}
      </PageHeader>

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Sección" className="inline-flex max-w-full self-start overflow-x-auto rounded-[var(--radius-ctl)] border border-line-strong p-1 [scrollbar-width:none]">
          {VIEWS.map((v) => (
            <button key={v.id} id={`tab-${v.id}`} type="button" role="tab" aria-selected={view === v.id} aria-controls="tx-panel" onClick={() => { setView(v.id); setMethod(''); setRecon(''); }}
              className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-[8px] px-3 text-[15px] font-semibold sm:px-5 ${view === v.id ? 'bg-chrome text-on-chrome' : 'text-muted hover:text-ink'}`}>{v.label}</button>
          ))}
        </div>
        {view !== 'fuera' && <Segmented label="Período" value={period} onChange={setPeriod} options={periodList.map((x) => ({ id: x.id, label: x.short }))} />}
      </div>

      <div id="tx-panel" role="tabpanel" aria-labelledby={`tab-${view}`} className="flex flex-col gap-6">
        {view !== 'fuera' && health && (
          <p role={health.tone === 'ok' ? 'status' : 'alert'} className={`flex items-start gap-2.5 rounded-[var(--radius-ctl)] px-4 py-2.5 text-[14px] font-medium ${health.tone === 'ok' ? 'bg-ok/12 text-ok-ink' : health.tone === 'warn' ? 'bg-warn/14 text-warn-ink' : 'bg-bad/12 text-bad-ink'}`}>
            <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${health.tone === 'ok' ? 'bg-ok' : health.tone === 'warn' ? 'bg-warn' : 'bg-bad'}`} />
            <span>{health.text} <span className="font-normal opacity-80">Se concilia sola cada 2 minutos.</span></span>
          </p>
        )}

        {view === 'fuera' ? <OutsideSales /> : !single ? <Together kind={view as 'todo' | 'transferencias'} span={span} now={now} /> : <>
        {pending.length > 0 && (
          <section aria-labelledby="tx-todo">
            <SectionLabel id="tx-todo">Para revisar</SectionLabel>
            <ActionList>{pending.map((x) => <ActionCard key={x.key} tone="warn" title={x.title} detail={x.detail} onClick={x.onClick} />)}</ActionList>
          </section>
        )}

        {!summary && sumError ? <ErrorState title="No pudimos cargar el resumen." message={sumError} retry={() => void loadSummary()} /> : !summary ? <SectionSkeleton /> : (
          <>
            <StatGrid>
              <Stat label="Cobrado" value={money(summary.gross)} sub={`${summary.count} ${summary.count === 1 ? noun.one : noun.many}${summary.units ? ` · ${summary.units} ${scope === 'barra' ? 'productos' : summary.units === 1 ? 'entrada' : 'entradas'}` : ''}`} />
              <Stat label="Neto estimado" value={money(netOf(summary))} sub={summary.mpFees ? `Después de ${money(summary.mpFees)} de comisión de Mercado Pago` : 'Sin comisiones de Mercado Pago'} />
              <Stat label={`Promedio por ${noun.one}`} value={money(averageOf(summary))} sub={scope === 'entradas' && summary.fees ? `Incluye ${money(summary.fees)} de cargo de servicio en total` : scope === 'barra' && summary.people ? `${summary.people} ${summary.people === 1 ? 'persona pagó' : 'personas pagaron'} con saldo` : undefined} />
              <Stat label={scope === 'barra' ? 'Anulado' : 'Devuelto'} value={money(summary.refunded)} tone={summary.refundedCount ? 'warn' : undefined} sub={summary.refundedCount ? `${summary.refundedCount} ${scope === 'barra' ? (summary.refundedCount === 1 ? 'venta anulada' : 'ventas anuladas') : (summary.refundedCount === 1 ? 'compra devuelta' : 'compras devueltas')}` : 'Nada'} />
            </StatGrid>

            <Card as="section">
              <CardTitle right={peak ? <span>Pico: <b className="num text-ink">{bucketLabel(peak.t, p.bucket)}</b> · <span className="num">{money(peak.amount)}</span></span> : undefined}>
                {scope === 'barra' ? 'Ventas' : 'Compras'} {BUCKET_NOUN[p.bucket]}
              </CardTitle>
              <TimeChart label={`${scope === 'barra' ? 'Ventas de barra' : 'Compras de entradas'} ${BUCKET_NOUN[p.bucket]}`} bucket={p.bucket} format={money} axis={compactMoney}
                points={series.map((x) => ({ t: x.t, values: [x.amount] }))} series={[{ label: 'Cobrado', className: 'bg-chart' }]}
                empty={scope === 'barra' ? 'Todavía no hay ventas de barra en este período.' : 'Todavía no hay compras en este período.'} />
            </Card>

            <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
              <Card as="section">
                <CardTitle>{scope === 'barra' ? 'Cómo se cobró' : 'Medios de pago'}</CardTitle>
                <RankBars label="Medios de pago" rows={summary.methods.map((m) => ({ key: m.name, label: METHOD_LABEL[m.name] ?? m.name, value: m.amount, display: money(m.amount), sub: `${pct(m.amount, summary.methods.reduce((a, b) => a + b.amount, 0))}% · ${m.count} ${m.count === 1 ? noun.one : noun.many}` }))} />
                {scope === 'barra' && summary.perks > 0 && <p className="mt-3 text-[14px] text-muted">Además se regalaron <b className="num text-ink">{money(summary.perks)}</b> en beneficios.</p>}
              </Card>
              {scope === 'entradas' ? (
                <>
                  <Card as="section">
                    <CardTitle>Por tipo de entrada</CardTitle>
                    <RankBars label="Por tipo de entrada" rows={summary.byType.map((t) => ({ key: t.name, label: <>{t.name}{t.vip && <span className="ml-2"><Badge tone="vio">VIP</Badge></span>}</>, value: t.amount, display: money(t.amount), sub: `${t.count} ${t.count === 1 ? 'vendida' : 'vendidas'}` }))} />
                  </Card>
                  <Card as="section">
                    <CardTitle>Por pública</CardTitle>
                    <RankBars label="Por pública" rows={summary.byPromoter.map((t) => ({ key: t.name, label: t.name, value: t.amount, display: money(t.amount), sub: `${t.count} ${t.count === 1 ? 'compra' : 'compras'}` }))} />
                  </Card>
                </>
              ) : (
                <>
                  <Card as="section">
                    <CardTitle>Lo más vendido</CardTitle>
                    <RankBars label="Productos más vendidos" rows={summary.byProduct.map((t) => ({ key: t.name, label: t.name, value: t.amount, display: money(t.amount), sub: `${t.count} ${t.count === 1 ? 'unidad' : 'unidades'}` }))} />
                  </Card>
                  <Card as="section">
                    <CardTitle>Por barra</CardTitle>
                    <RankBars label="Por barra" rows={summary.byBar.map((t) => ({ key: t.name, label: t.name, value: t.amount, display: money(t.amount), sub: `${t.count} ${t.count === 1 ? 'venta' : 'ventas'} · promedio ${money(t.count ? t.amount / t.count : 0)}` }))} />
                  </Card>
                  <Card as="section">
                    <CardTitle>Por barman</CardTitle>
                    <RankBars label="Por barman" rows={summary.byStaff.map((t) => ({ key: t.name, label: t.name, value: t.amount, display: money(t.amount), sub: `${t.count} ${t.count === 1 ? 'venta' : 'ventas'}${t.voided ? ` · ${t.voided} ${t.voided === 1 ? 'anulada' : 'anuladas'}` : ''}` }))} />
                  </Card>
                </>
              )}
              <Card as="section">
                <CardTitle>Conciliación con Mercado Pago</CardTitle>
                <RankBars label="Conciliación" limit={5} wide={scope === 'barra'} max={Math.max(1, ...RECON_ORDER.map((r) => reconAmount(summary.recon, r)))}
                  rows={RECON_ORDER.filter((r) => reconCount(summary.recon, r) > 0).map((r): RankRow => ({
                    key: r, value: reconAmount(summary.recon, r), display: money(reconAmount(summary.recon, r)), className: reconBar[r],
                    label: <span className="inline-flex items-center gap-2"><span aria-hidden className={`size-2 rounded-full ${reconBar[r]}`} />{RECON_LABEL[r]}</span>,
                    sub: `${reconCount(summary.recon, r)} · ${r === 'no_aplica' ? 'efectivo, saldo o gratis: no pasan por Mercado Pago' : r === 'manual' ? 'resueltas a mano con nota' : r === 'conciliada' ? `con su pago${summary.recon.fees ? ` · comisión ${money(summary.recon.fees)}` : ''}` : r === 'error' ? 'sin pago en Mercado Pago' : 'esperando el pago'}`,
                  }))} />
              </Card>
            </div>
          </>
        )}

        <section ref={listRef} aria-labelledby="tx-list" className="scroll-mt-24">
          <SectionLabel id="tx-list" right={totals ? <span className="num">{totals.rows} {totals.rows === 1 ? 'resultado' : 'resultados'}</span> : undefined}>{scope === 'barra' ? 'Ventas de barra' : 'Compras de entradas'}</SectionLabel>
          <div className="mb-3 flex flex-col gap-3">
            <Segmented label="Conciliación" value={recon} onChange={setRecon} options={[{ id: '' as const, label: 'Todas' }, ...RECON_ORDER.map((r) => ({ id: r, label: <>{RECON_CHIP[r]}{rt && reconCount(rt, r) > 0 && <span className="num ml-1.5 opacity-70">{reconCount(rt, r)}</span>}</> }))]} />
            <form role="search" className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" onSubmit={(e) => e.preventDefault()}>
              <Field label="Buscar"><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={scope === 'barra' ? 'Barman, producto o número de pago' : 'Nombre, mail, DNI, código o número de pago'} /></Field>
              <Field label="Medio de pago"><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Todos</option>{METHODS[scope].map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select></Field>
            </form>
          </div>
          {error && !rows && <ErrorState title="No pudimos cargar las transacciones." message={error} retry={() => void load()} />}
          {!rows && !error && <SectionSkeleton />}
          {rows && (rows.length === 0 ? (
            <EmptyState title="No hay transacciones con esos filtros">{recon || method || query ? 'Probá sacar algún filtro.' : scope === 'barra' ? 'Las ventas de barra aparecen acá apenas se cargan.' : 'Las compras aparecen acá apenas se pagan.'}</EmptyState>
          ) : (
            <ListBox className="!px-0 sm:!px-0">
              <ul>
                {rows.map((r) => <TxItem key={r.id} r={r} scope={scope} now={now} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} onLink={() => setLinking(r)} onAccept={() => setAccepting(r)} />)}
              </ul>
            </ListBox>
          ))}
          {rows && rows.length >= limit && <div className="mt-3 flex justify-center"><Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Ver más</Button></div>}
        </section>

        {rows && (
          <section ref={looseRef} aria-labelledby="tx-loose" className="scroll-mt-24">
            <SectionLabel id="tx-loose">Pagos en Mercado Pago sin transacción{unmatched.length ? ` · ${unmatched.length} · ${money(unmatchedValue)}` : ''}</SectionLabel>
            {unmatched.length === 0 ? (
              <ListBox><p className="py-5 text-[15px] text-muted">Todo lo que entró a Mercado Pago en los últimos 7 días tiene su transacción.</p></ListBox>
            ) : (
              <>
                <p className="mb-2 text-[14px] text-muted">Entró plata que nadie cargó: puede ser una venta de barra cargada como efectivo, una venta sin cargar, o plata que no es de la fiesta.</p>
                <ListBox className="!px-0 sm:!px-0">
                  <ul>
                    {unmatched.map((x) => (
                      <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-b-0">
                        <span className="min-w-0 text-[15px]"><b className="num font-semibold">{money(x.amount)}</b> · {x.payer ?? 'Sin nombre'}<span className="block text-[13px] text-muted">{dateTime(x.at)} · {ago(x.at, now)} · pago {x.id}{x.method ? ` · ${x.method}` : ''}</span></span>
                        <Button size="sm" variant="ghost" onClick={() => setIgnoring(x)}>No es de la fiesta</Button>
                      </li>
                    ))}
                  </ul>
                </ListBox>
              </>
            )}
          </section>
        )}
        </>}
      </div>

      <LinkModal row={linking} scope={scope} payments={unmatched} onClose={() => setLinking(null)} onDone={async () => { setLinking(null); await reload(); }} />
      <NoteModal
        open={!!accepting} onClose={() => setAccepting(null)} title="Dar por buena sin pago de Mercado Pago" submit="Dar por buena"
        text={accepting ? `La transacción de ${accepting.who} por ${money(accepting.amount)} queda como "Verificada a mano". Escribí por qué: por ejemplo, la plata entró a otra cuenta.` : ''}
        onSubmit={async (note) => { const r = await transactions.accept(scope === 'barra' ? 'barra' : 'orden', accepting!.id, note); if (!r.ok) return toast(r.error, 'bad'); toast('Listo: quedó verificada a mano.'); setAccepting(null); await reload(); }}
      />
      <NoteModal
        open={!!ignoring} onClose={() => setIgnoring(null)} title="Descartar este pago" submit="Descartar"
        text={ignoring ? `El pago de ${money(ignoring.amount)} de ${ignoring.payer ?? 'alguien'} deja de aparecer acá. Escribí por qué (por ejemplo, "me lo mandó un amigo").` : ''}
        onSubmit={async (note) => { const r = await transactions.ignorePayment(ignoring!.id, note); if (!r.ok) return toast(r.error, 'bad'); toast('Pago descartado.'); setIgnoring(null); await reload(); }}
      />
    </>
  );
}
