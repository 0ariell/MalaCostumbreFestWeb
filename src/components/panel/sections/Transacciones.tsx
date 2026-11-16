import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { transactions, type TxFilters } from '@/lib/data/supabase/transactions';
import { useDB } from '@/lib/data';
import { downloadCsv } from '@/lib/csv';
import { compactMoney, dateTime, money, pct } from '@/lib/domain/money';
import { BUCKET_NOUN, averageOf, bucketLabel, defaultPeriod, fillSeries, netOf, peakOf, periods, type Bucket, type TxSummary } from '@/lib/domain/insights';
import {
  METHOD_LABEL, RECON_LABEL, STATE_LABEL, mergeMethods, mergeRows, reconHealth, transferAmount, transferTotals,
  type MpPayment, type ReconState, type ReconStatus, type ScopedRow, type TxRow, type TxScope, type TxState, type TxTotals,
} from '@/lib/domain/transactions';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Icon } from '@/components/ui/Icon';
import { ActionCard, ActionList, Badge, Card, CardTitle, EmptyState, Field, ListBox, Modal, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { RankBars, Segmented, TimeChart, type RankRow } from '../Charts';
import { PageHeader, SectionSkeleton } from './shared';
import { useLiveRefresh } from '@/lib/realtime/changes';
import { OutsideSales } from './OutsideSales';

const RECON_ORDER: ReconState[] = ['sin_conciliar', 'error', 'conciliada', 'manual', 'no_aplica'];
const RECON_CHIP: Record<ReconState, string> = { sin_conciliar: 'Sin conciliar', error: 'Con error', conciliada: 'Conciliadas', manual: 'A mano', no_aplica: 'No aplica' };
const METHODS: Record<TxScope, string[]> = { entradas: ['mp', 'transferencia', 'gratis', 'beneficio', 'efectivo'], barra: ['efectivo', 'transferencia', 'saldo'] };
const PAGE = 100;
/** Lo que mueve plata: entradas, pagos de Mercado Pago, conciliación y barra. */
const TX_TABLES = ['orders', 'mp_payments', 'recon_items', 'bar_sales', 'wallet_txns', 'bar_withdrawals'];
/** Pestañas: todo junto, cada sección y las transferencias de las dos. */
type View = TxScope | 'todo' | 'transferencias' | 'fuera';
const VIEWS: { id: View; label: string }[] = [{ id: 'todo', label: 'Todo' }, { id: 'entradas', label: 'Entradas' }, { id: 'barra', label: 'Barra' }, { id: 'fuera', label: 'Vendidas por fuera' }, { id: 'transferencias', label: 'Transferencias' }];

const stateTone: Record<TxState, 'ok' | 'neutral' | 'warn'> = { verificada: 'ok', pendiente: 'neutral', vencida: 'neutral', devuelta: 'warn', anulada: 'neutral' };
const reconTone: Record<ReconState, 'ok' | 'warn' | 'bad' | 'vio' | 'neutral'> = { conciliada: 'ok', sin_conciliar: 'warn', error: 'bad', manual: 'vio', no_aplica: 'neutral' };
const reconBar: Record<ReconState, string> = { conciliada: 'bg-ok', sin_conciliar: 'bg-warn', error: 'bg-bad', manual: 'bg-violet', no_aplica: 'bg-faint/60' };
const reconCount = (t: TxTotals, r: ReconState) => ({ conciliada: t.reconciledCount, sin_conciliar: t.unreconciledCount, error: t.errorCount, manual: t.manualCount, no_aplica: t.notApplicableCount })[r];
const reconAmount = (t: TxTotals, r: ReconState) => ({ conciliada: t.reconciled, sin_conciliar: t.unreconciled, error: t.error, manual: t.manual, no_aplica: t.notApplicable })[r];

function ago(iso: string, now: number) {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return min < 1 ? 'recién' : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

/**
 * Transacciones (dueños): la plata del período de un vistazo y cada cobro, en dos secciones (Entradas y Barra).
 * Arriba lo que hay que revisar; después cuánto entró (bruto, neto de Mercado Pago, promedio, devuelto),
 * cómo vino en el tiempo, de dónde (medio, tipo, pública / producto, barra, barman) y al final la lista.
 * Cada cobro tiene dos estados: "Verificada" (el sistema la registró) y la conciliación con Mercado Pago.
 * La conciliación corre sola cada 10 minutos; acá se ve cómo le fue y se puede pedir ahora.
 */
export default function Transacciones() {
  const eventDate = useDB((db) => db.event.date);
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

function TxItem({ r, scope, now, open, onToggle, onLink, onAccept, tag }: { r: TxRow; scope: TxScope; now: number; open: boolean; onToggle: () => void; onLink?: () => void; onAccept?: () => void; tag?: string }) {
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
function Together({ kind, span, now }: { kind: 'todo' | 'transferencias'; span: () => { from: string | null; to: string | null; bucket: Bucket }; now: number }) {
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
