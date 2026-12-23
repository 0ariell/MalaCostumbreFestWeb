import { EXTRA_TEXT } from '@/lib/domain/extraText';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { scans, type ScanFilters } from '@/lib/data/supabase/scans';
import { useEventDate } from '@/lib/data/refs';
import { downloadCsv } from '@/lib/csv';
import { dateTime, money, pct } from '@/lib/domain/money';
import { BUCKET_NOUN, bucketLabel, defaultPeriod, duration, fillSeries, peakOf, periods, type ScanSummary } from '@/lib/domain/insights';
import { ACTION_LABEL, REASON_HINT, reasonLabel, resultText, topReasons, type Scan, type ScanPlace, type ScanTotals } from '@/lib/domain/scans';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Icon } from '@/components/ui/Icon';
import { Badge, Card, CardTitle, EmptyState, Field, ListBox, Progress, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { RankBars, Segmented, TimeChart } from '../Charts';
import { PageHeader, SectionSkeleton } from './shared';
import { useQuery } from '@/lib/data/query';

const PLACES: { id: ScanPlace | ''; label: string }[] = [{ id: 'puerta', label: 'Puerta' }, { id: 'barra', label: 'Barra' }, { id: '', label: 'Todos' }];
const RESULTS = [{ id: '' as const, label: 'Todos' }, { id: 'validos' as const, label: 'Válidos' }, { id: 'invalidos' as const, label: 'Rechazados' }];
const PAGE = 100;
const PEAK_NOUN = { '15min': 'en 15 minutos', hora: 'en esa hora', dia: 'ese día' } as const;

const hms = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
const time = (iso: string) => hms.format(new Date(iso));
const people = (n: number) => `${n.toLocaleString('es-AR')} ${n === 1 ? 'persona' : 'personas'}`;

/**
 * Escaneos de QR (dueños). Arriba, cuánta gente entró de cuántas entradas vendidas (total y por tipo) y a qué ritmo;
 * después los ingresos y rechazos en el tiempo, por qué se rechazan, en qué puerta y quién escanea;
 * al final cada QR que se leyó en la puerta o en la barra, si pasó o no y por qué. Se actualiza solo cada 15 segundos.
 */
export default function Escaneos() {
  const eventDate = useEventDate();
  const periodList = useMemo(() => periods(eventDate, Date.now(), 'puerta'), [eventDate]);
  const [period, setPeriod] = useState(() => defaultPeriod(periodList, '24h'));
  const [place, setPlace] = useState<ScanPlace | ''>('puerta');
  const [result, setResult] = useState<'' | 'validos' | 'invalidos'>('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [ticket, setTicket] = useState<{ id: string; name: string } | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => { const id = setTimeout(() => setQuery(q), 300); return () => clearTimeout(id); }, [q]);
  useEffect(() => { setLimit(PAGE); setOpenId(null); }, [place, result, period, query, ticket]);

  const span = useCallback(() => periods(eventDate, Date.now(), 'puerta').find((x) => x.id === period) ?? periodList[0], [eventDate, period, periodList]);
  const filters = useCallback((extra: Partial<ScanFilters> = {}): ScanFilters => {
    const p = span();
    return { place: place || null, result: result || null, q: query, ticket: ticket?.id ?? null, from: ticket ? null : p.from, to: ticket ? null : p.to, limit, ...extra };
  }, [span, place, result, query, ticket, limit]);

  // Consultas por pantalla (F5.2): la clave describe el pedido; el período va por su nombre y las horas se calculan
  // al pedir. De noche se mira en vivo: cada QR leído aparece al instante (respaldo cada 15 s si se corta la señal).
  const live = { tables: ['qr_scans', 'tickets', 'checkins'], fallbackMs: 15_000 };
  const list = useQuery(`escaneos:${place}:${result}:${period}:${query}:${ticket?.id ?? ''}:${limit}`, (signal) => scans.overview(filters(), signal), live);
  const sum = useQuery(`escaneos-resumen:${period}`, (signal) => { const p = span(); return scans.summary(p.from, p.to, p.bucket, signal); }, live);
  const rows: Scan[] | null = list.data?.rows ?? null;
  const totals: ScanTotals | null = list.data?.totals ?? null;
  const summary: ScanSummary | null = sum.data ?? null;
  const { error } = list;
  const sumError = sum.error;
  const now = list.at || Date.now();
  const load = list.refetch;
  const loadSummary = sum.refetch;

  async function exportCsv() {
    setExporting(true);
    const all: Scan[] = [];
    const r = await scans.overview(filters({ limit: 500 }));
    setExporting(false);
    if (!r.ok) { toast(r.error, 'bad'); return; }
    all.push(...r.value.rows);
    downloadCsv(`escaneos-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Hora', 'Lugar', 'Qué pasó', 'Resultado', 'Motivo', 'Nombre', 'DNI', 'Tipo de entrada', 'VIP', 'Saldo', 'Debía', 'Puesto', 'Escaneó', 'Celular', 'Se subió'],
      ...all.map((s) => [dateTime(s.at), s.place === 'barra' ? 'Barra' : 'Puerta', ACTION_LABEL[s.action] ?? s.action, s.ok ? 'Válido' : 'Rechazado', reasonLabel(s.reason), s.name ?? '', s.dni ?? '', s.type ?? '', s.vip ? 'Sí' : '', s.balance ?? '', s.due ?? '', s.gate ?? '', s.who, s.device ?? '', s.action === 'sin_senal' ? dateTime(s.uploadedAt) : '']),
    ]);
    toast(r.value.totals.rows > all.length ? `Descargados los últimos ${all.length} de ${r.value.totals.rows}. Achicá el período para bajar el resto.` : `Descargados ${all.length} escaneos.`);
  }

  const p = span();
  const reasons = totals ? topReasons(totals) : [];

  return (
    <>
      <PageHeader title="Escaneos de QR">
        <Button variant="secondary" loading={exporting} onClick={() => void exportCsv()}><Icon name="download" size={18} /> Descargar</Button>
      </PageHeader>

      {ticket && (
        <p role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-chrome/10 px-4 py-2.5 text-[15px] font-medium">
          <span>Historial de la entrada de <b>{ticket.name}</b>: todas las veces que se leyó su QR.</span>
          <Button size="sm" variant="ghost" onClick={() => setTicket(null)}>Ver todos los escaneos</Button>
        </p>
      )}

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Lugar" className="inline-flex self-start rounded-[var(--radius-ctl)] border border-line-strong p-1">
          {PLACES.map((x) => (
            <button key={x.id || 'todos'} id={`tab-${x.id || 'todos'}`} type="button" role="tab" aria-selected={place === x.id} aria-controls="scan-panel" onClick={() => setPlace(x.id)}
              className={`min-h-10 cursor-pointer rounded-[8px] px-5 text-[15px] font-semibold ${place === x.id ? 'bg-chrome text-on-chrome' : 'text-muted hover:text-ink'}`}>{x.label}</button>
          ))}
        </div>
        <Segmented label="Período" value={period} disabled={!!ticket} onChange={setPeriod} options={periodList.map((x) => ({ id: x.id, label: x.short }))} />
      </div>

      <div id="scan-panel" role="tabpanel" aria-labelledby={`tab-${place || 'todos'}`} className="flex flex-col gap-6">
        {!ticket && (summary ? (place === 'barra' ? <BarSummary s={summary} p={p} now={now} /> : <DoorSummary s={summary} p={p} now={now} />) : sumError ? <ErrorState title="No pudimos cargar el resumen." message={sumError} retry={() => void loadSummary()} /> : <SectionSkeleton />)}

        <section aria-labelledby="scan-list">
          <SectionLabel id="scan-list" right={totals ? <span className="num">{totals.rows} {totals.rows === 1 ? 'lectura' : 'lecturas'}</span> : undefined}>Cada lectura, en vivo</SectionLabel>
          <div className="mb-3 flex flex-col gap-3">
            <Segmented label="Resultado" value={result} onChange={setResult} options={RESULTS.map((r) => ({ id: r.id, label: <>{r.label}{totals && r.id && <span className="num ml-1.5 opacity-70">{r.id === 'validos' ? totals.valid : totals.invalid}</span>}</> }))} />
            {reasons.length > 0 && result !== 'validos' && (
              <p className="text-[14px] text-muted">Rechazos: {reasons.map((r, i) => <span key={r.reason}>{i ? ' · ' : ''}<b className="num text-ink">{r.count}</b> {r.label.toLowerCase()}</span>)}</p>
            )}
            <form role="search" onSubmit={(e) => e.preventDefault()}>
              <Field label="Buscar"><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, DNI, tipo de entrada, puerta o quién escaneó" /></Field>
            </form>
          </div>
          {error && !rows && <ErrorState title="No pudimos cargar los escaneos." message={error} retry={() => void load()} />}
          {!rows && !error && <SectionSkeleton />}
          {rows && (rows.length === 0 ? (
            <EmptyState title="No hay escaneos con esos filtros">{result || query || place ? 'Probá sacar algún filtro o cambiar el período.' : 'Cada QR que se lea en la puerta o en la barra aparece acá al instante.'}</EmptyState>
          ) : (
            <ListBox className="!px-0 sm:!px-0">
              <ul>
                {rows.map((s) => (
                  <ScanItem key={s.id} s={s} open={openId === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)}
                    onHistory={ticket || !s.ticketId ? undefined : () => setTicket({ id: s.ticketId!, name: s.name ?? 'esta persona' })} />
                ))}
              </ul>
            </ListBox>
          ))}
          {rows && rows.length >= limit && <div className="mt-3 flex justify-center"><Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Ver más</Button></div>}
        </section>
      </div>
    </>
  );
}

type P = ReturnType<typeof periods>[number];

/** Puerta: asistencia, ritmo, curva de ingresos y dónde se traba. */
function DoorSummary({ s, p, now }: { s: ScanSummary; p: P; now: number }) {
  const series = fillSeries(s.series, p.bucket, (t) => ({ t, ok: 0, rejected: 0 }), p.from, p.to, now);
  const peak = peakOf(series, (x) => x.ok);
  const reasons = Object.entries(s.reasons).sort((a, b) => b[1] - a[1]);
  const share = pct(s.inside, s.sold);
  return (
    <>
      <Card as="section" className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center">
        <div>
          <h2 className="text-[15px] font-semibold text-muted">Adentro ahora</h2>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3"><span className="num text-[52px] leading-none font-bold tracking-tight [font-stretch:110%]">{s.inside.toLocaleString('es-AR')}</span><span className="text-[16px] text-muted">de {s.sold.toLocaleString('es-AR')} entradas vendidas</span></p>
          <div className="mt-4"><Progress thick value={s.inside} max={Math.max(1, s.sold)} tone="chrome" label={`${share}% de las entradas vendidas ya entraron`} /></div>
          <p className="mt-2 text-[14px] text-muted"><b className="num text-ink">{share}%</b> ya entró{s.sold > s.inside ? ` · faltan ${people(s.sold - s.inside)}` : ''}{s.capacity ? ` · capacidad ${s.capacity.toLocaleString('es-AR')}` : ''}</p>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-2 border-t border-line pt-4"><span className="text-[15px] font-semibold text-muted">QR escaneados</span><span className="num text-[28px] leading-none font-bold">{s.qrScanned.toLocaleString('es-AR')}</span><span className="text-[15px] text-muted">de {s.qrTotal.toLocaleString('es-AR')} QR</span></p>
          <p className="mt-1 text-[13px] text-muted">Un grupo o una mesa es un solo QR para varias personas.{s.reads ? <> En total se leyeron <b className="num text-ink">{s.reads.toLocaleString('es-AR')}</b> veces (con rechazos y repetidos).</> : ''}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <Figure label="Últimos 15 minutos" value={`+${s.last15}`} sub={s.last15 ? `${(s.last15 / 15).toLocaleString('es-AR', { maximumFractionDigits: 1 })} por minuto` : 'Nadie entró'} />
          <Figure label="Pico" value={peak ? bucketLabel(peak.t, p.bucket) : '—'} sub={peak ? `${people(peak.ok)} ${PEAK_NOUN[p.bucket]}` : 'Sin ingresos en el período'} />
          <Figure label="Rechazados" value={String(s.rejected)} tone={s.rejected ? 'warn' : undefined} sub={s.reads ? `${pct(s.rejected, s.reads)}% de las lecturas` : 'Ninguno'} />
          <Figure label="Sin señal" value={String(s.offline)} sub={s.offline ? `Se subieron hasta ${duration(s.offlineMaxDelay)} después` : s.manual ? `${s.manual} a mano desde la lista` : 'Todo subió al instante'} />
        </dl>
      </Card>

      {s.extras.length > 0 && <Card as="section">
        <CardTitle>Adicionales</CardTitle>
        <RankBars label="Adicionales usados" max={100} empty="Todavía no se vendió ninguno."
          rows={s.extras.map((x) => ({ key: x.name, value: pct(x.used, x.sold), display: `${x.used} de ${x.sold}`, sub: EXTRA_TEXT[x.kind].done, label: x.name }))} />
        <p className="mt-3 text-[13px] text-muted">No cuentan como personas adentro.</p>
      </Card>}

      <Card as="section">
        <CardTitle right={s.first ? <span>Primer ingreso <b className="num text-ink">{bucketLabel(s.first, '15min')}</b></span> : undefined}>Ingresos {BUCKET_NOUN[p.bucket]}</CardTitle>
        <TimeChart label={`Ingresos y rechazos en la puerta ${BUCKET_NOUN[p.bucket]}`} bucket={p.bucket} format={(v) => String(v)} axis={(v) => String(Math.round(v))}
          points={series.map((x) => ({ t: x.t, values: [x.ok, x.rejected] }))} series={[{ label: 'Entraron', className: 'bg-chart' }, { label: 'Rechazados', className: 'bg-chart-bad' }]}
          empty="Todavía no entró nadie en este período." />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section">
          <CardTitle>Por tipo de entrada</CardTitle>
          <RankBars label="Asistencia por tipo de entrada" max={100} empty="Todavía no hay entradas vendidas."
            rows={s.byType.map((t) => ({ key: t.name, value: pct(t.inside, t.sold), display: `${t.inside} de ${t.sold}`, sub: `${pct(t.inside, t.sold)}% adentro`, label: <>{t.name}{t.vip && <span className="ml-2"><Badge tone="vio">VIP</Badge></span>}</> }))} />
        </Card>
        <Card as="section">
          <CardTitle>Por qué se rechazaron</CardTitle>
          <RankBars label="Motivos de rechazo" empty="No se rechazó ningún QR en este período."
            rows={reasons.map(([r, c]) => ({ key: r, label: reasonLabel(r), value: c, display: String(c), sub: REASON_HINT[r], className: 'bg-chart-bad' }))} />
        </Card>
        <Card as="section">
          <CardTitle>Por puerta</CardTitle>
          <RankBars label="Por puerta" empty="Sin lecturas en este período."
            rows={s.byGate.map((g) => ({ key: g.name, label: g.name, value: g.ok, display: people(g.ok), sub: g.rejected ? `${g.rejected} ${g.rejected === 1 ? 'rechazado' : 'rechazados'}` : 'Sin rechazos' }))} />
        </Card>
        <Card as="section">
          <CardTitle>Quién escanea</CardTitle>
          <RankBars label="Por quién escanea" empty="Sin lecturas en este período."
            rows={s.byStaff.map((g) => ({ key: g.name, label: g.name, value: g.reads ?? g.ok, display: `${g.reads ?? g.ok} ${(g.reads ?? g.ok) === 1 ? 'lectura' : 'lecturas'}`, sub: `${people(g.ok)} entraron${g.rejected ? ` · ${g.rejected} ${g.rejected === 1 ? 'rechazado' : 'rechazados'}` : ''}` }))} />
        </Card>
      </div>
    </>
  );
}

/** Barra: cuántas consultas de saldo, de cuánta gente y con qué saldo. */
function BarSummary({ s, p, now }: { s: ScanSummary; p: P; now: number }) {
  const b = s.bar;
  const series = fillSeries(b.series, p.bucket, (t) => ({ t, ok: 0, rejected: 0 }), p.from, p.to, now);
  const reasons = Object.entries(b.reasons).sort((x, y) => y[1] - x[1]);
  return (
    <>
      <StatGrid>
        <Stat label="QR leídos en la barra" value={String(b.lookups)} sub={`${b.valid} válidos`} />
        <Stat label="Personas" value={String(b.people)} sub="Distintas que consultaron saldo" />
        <Stat label="Saldo promedio" value={money(b.avgBalance)} sub="Al momento de escanear" />
        <Stat label="Rechazados" value={String(b.rejected)} tone={b.rejected ? 'warn' : undefined} sub={b.rejected ? `${pct(b.rejected, b.lookups)}% de las lecturas` : 'Ninguno'} />
      </StatGrid>
      <Card as="section">
        <CardTitle>Lecturas en la barra {BUCKET_NOUN[p.bucket]}</CardTitle>
        <TimeChart label={`Lecturas de QR en la barra ${BUCKET_NOUN[p.bucket]}`} bucket={p.bucket} format={(v) => String(v)} axis={(v) => String(Math.round(v))}
          points={series.map((x) => ({ t: x.t, values: [x.ok, x.rejected] }))} series={[{ label: 'Válidos', className: 'bg-chart' }, { label: 'Rechazados', className: 'bg-chart-bad' }]}
          empty="Todavía no se leyó ningún QR en la barra en este período." />
      </Card>
      {reasons.length > 0 && (
        <Card as="section">
          <CardTitle>Por qué se rechazaron</CardTitle>
          <RankBars label="Motivos de rechazo en la barra" rows={reasons.map(([r, c]) => ({ key: r, label: reasonLabel(r), value: c, display: String(c), sub: REASON_HINT[r], className: 'bg-chart-bad' }))} />
        </Card>
      )}
    </>
  );
}

function Figure({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'warn' }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] font-medium text-muted">{label}</dt>
      <dd className={`num mt-1 text-[24px] leading-none font-bold tracking-tight [font-stretch:110%] ${tone === 'warn' ? 'text-warn-ink' : 'text-ink'}`}>{value}</dd>
      {sub && <dd className="mt-1 text-[13px] text-muted">{sub}</dd>}
    </div>
  );
}

function ScanItem({ s, open, onToggle, onHistory }: { s: Scan; open: boolean; onToggle: () => void; onHistory?: () => void }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2">
        <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${s.ok ? 'bg-ok' : 'bg-bad'}`} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[15px] font-semibold">{s.name ?? (s.qr ? 'QR desconocido' : 'Sin nombre')}</span>
            {s.vip && <Badge tone="vio">VIP</Badge>}
          </span>
          <span className="block truncate text-[14px] text-muted">{[s.type, s.place === 'barra' ? 'Barra' : s.gate ?? 'Puerta', s.who].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <Badge tone={s.ok ? 'ok' : 'bad'}>{resultText(s)}</Badge>
          <span className="num text-[13px] text-faint">{time(s.at)}{s.action === 'sin_senal' ? ' · sin señal' : ''}</span>
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-line bg-surface-2/50 px-4 py-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            <Fig label="Qué pasó" value={ACTION_LABEL[s.action] ?? s.action} />
            <Fig label="Hora" value={dateTime(s.at)} />
            {s.action === 'sin_senal' && <Fig label="Se subió" value={dateTime(s.uploadedAt)} />}
            <Fig label="DNI" value={s.dni} />
            <Fig label="Tipo de entrada" value={s.type} />
            <Fig label={s.place === 'barra' ? 'Saldo en ese momento' : 'Saldo de consumición'} value={s.balance == null ? null : money(s.balance)} />
            <Fig label="Debía (seña)" value={s.due ? money(s.due) : null} />
            <Fig label="Grupo" value={s.groupSize ? `${s.groupSize} personas` : null} />
            <Fig label="Puesto" value={s.place === 'barra' ? 'Barra' : s.gate} />
            <Fig label="Escaneó" value={s.who} />
            <Fig label="Celular" value={s.device} />
            <Fig label="QR" value={s.fixed == null ? null : s.fixed ? 'El de la entrada (fijo)' : 'El que cambia cada 30 s'} />
            <Fig label="Comienzo del QR leído" value={s.qr} />
            <Fig label="Entrada" value={s.ticketId ? s.ticketId.slice(0, 8) : null} />
          </dl>
          {onHistory && <div><Button variant="secondary" onClick={onHistory}>Ver todos los escaneos de esta entrada</Button></div>}
        </div>
      )}
    </li>
  );
}

function Fig({ label, value }: { label: string; value?: string | number | null }) {
  if (value === null || value === undefined || value === '') return null;
  return <div className="min-w-0"><dt className="text-[13px] text-muted">{label}</dt><dd className="break-words text-[15px] font-medium">{value}</dd></div>;
}
