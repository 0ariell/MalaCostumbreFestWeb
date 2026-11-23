import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { guests, BUYERS_PAGE } from '@/lib/data/supabase/guests';
import { shortDate } from '@/lib/data/supabase/events';
import type { GuestBar, GuestBuyersPage, GuestDoor, GuestSales, GuestView } from '@/lib/domain/guest';
import { BUCKET_NOUN, fillSeries, peakOf, bucketLabel } from '@/lib/domain/insights';
import { compactMoney, dateTime, money, pct, time } from '@/lib/domain/money';
import { Badge, Card, CardTitle, EmptyState, Field, ListBox, Progress, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { RankBars, TimeChart } from '../Charts';
import { PageHeader, SectionSkeleton } from './shared';

/**
 * "Lo que podés ver": el inicio del invitado. Solo mirar, de una sola fecha, y solo los bloques que un dueño le prendió.
 * Todo sale de guest_view / guest_buyers: la base vuelve a verificar el acceso en cada pedido (la pantalla no es la barrera).
 */
const REFRESH_MS = 60_000;
const n = (v: number) => v.toLocaleString('es-AR');
const people = (v: number) => `${n(v)} ${v === 1 ? 'persona' : 'personas'}`;

export default function Invitado() {
  const [view, setView] = useState<GuestView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const load = useCallback(async () => {
    setBusy(true);
    const r = await guests.view();
    setBusy(false);
    if (r.ok) { setView(r.value); setError(''); setAt(Date.now()); } else setError(r.error);
  }, []);
  useEffect(() => {
    void load();
    // Se actualiza solo cada minuto mientras la pantalla está a la vista.
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!view) return error
    ? <><PageHeader title="Lo que podés ver" description="" /><ErrorState title="No pudimos cargar los datos." message={error} retry={() => void load()} /></>
    : <SectionSkeleton />;

  const e = view.event;
  const none = view.scopes.length === 0;
  return (
    <>
      <PageHeader title="Lo que podés ver" description={<>{e.name} · {shortDate(e.startsAt)}{e.venue ? ` · ${e.venue}` : ''}. Es solo para mirar{none ? '' : ': se actualiza solo cada minuto'}.</>}>
        {!none && (
          <span className="flex items-center gap-3 text-[13px] text-muted">
            {at && <span aria-live="polite">Actualizado {time(new Date(at).toISOString())}</span>}
            <Button size="sm" variant="ghost" loading={busy} onClick={() => void load()}>Actualizar</Button>
          </span>
        )}
      </PageHeader>
      {error && <p role="alert" className="mb-5 rounded-[var(--radius-ctl)] bg-warn/12 px-4 py-2.5 text-[15px] text-warn-ink">No pudimos actualizar: {error} Mostramos lo último que cargó.</p>}
      {none ? (
        <EmptyState title="Todavía no te dieron acceso a ningún dato de esta fecha.">
          Pedíselo a quien te invitó. Apenas te lo prenda, lo vas a ver acá.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          {view.sales && <Sales s={view.sales} />}
          {view.door && <Door d={view.door} />}
          {view.bar && <Bar b={view.bar} />}
          {view.scopes.includes('compradores') && <Buyers />}
        </div>
      )}
    </>
  );
}

function Sales({ s }: { s: GuestSales }) {
  const byDay = fillSeries(s.byDay, 'dia', (t) => ({ t, amount: 0, count: 0 }), null, s.byDay.length ? s.byDay[s.byDay.length - 1].t : null);
  return (
    <section aria-labelledby="g-ventas" className="flex flex-col gap-4">
      <SectionLabel id="g-ventas">Ventas</SectionLabel>
      <StatGrid>
        <Stat label="Recaudado" value={money(s.gross)} sub={s.outside ? `Incluye ${money(s.outside)} cobrados por fuera` : s.refunded ? `Devuelto ${money(s.refunded)}` : 'Entradas pagadas'} />
        <Stat label="Entradas vendidas" value={n(s.sold)} sub={s.quota ? `de ${n(s.quota)} disponibles` : undefined}>
          {s.quota > 0 && <Progress value={s.sold} max={s.quota} tone="chrome" label={`${pct(s.sold, s.quota)}% vendido`} />}
        </Stat>
        <Stat label="Compras" value={n(s.orders)} sub={s.last ? `Última ${dateTime(s.last)}` : 'Todavía ninguna'} />
      </StatGrid>
      <Card as="section">
        <CardTitle>Ventas {BUCKET_NOUN.dia}</CardTitle>
        <TimeChart label={`Ventas ${BUCKET_NOUN.dia}`} bucket="dia" format={money} axis={compactMoney}
          points={byDay.map((p) => ({ t: p.t, values: [p.amount] }))} series={[{ label: 'Ventas', className: 'bg-chart' }]}
          empty="Todavía no hay ventas." />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section">
          <CardTitle>Por tipo de entrada</CardTitle>
          <RankBars label="Ventas por tipo de entrada" empty="Todavía no hay ventas."
            rows={s.byType.map((t) => ({ key: `${t.name}-${t.vip}`, label: <>{t.name}{t.vip && <span className="ml-2"><Badge tone="vio">VIP</Badge></span>}</>, value: t.amount, display: money(t.amount), sub: `${n(t.count)} ${t.count === 1 ? 'vendida' : 'vendidas'}${t.people > t.count ? ` · ${people(t.people)}` : ''}` }))} />
        </Card>
        <Card as="section">
          <CardTitle>Por pública</CardTitle>
          <RankBars label="Ventas por pública" empty="Todavía no hay ventas."
            rows={s.byPromoter.map((p) => ({ key: p.name, label: p.name, value: p.amount, display: money(p.amount), sub: `${n(p.count)} ${p.count === 1 ? 'compra' : 'compras'}` }))} />
        </Card>
      </div>
    </section>
  );
}

function Door({ d }: { d: GuestDoor }) {
  const series = fillSeries(d.byHour, 'hora', (t) => ({ t, ok: 0, rejected: 0 }), null, d.byHour.length ? d.byHour[d.byHour.length - 1].t : null);
  const peak = peakOf(series, (x) => x.ok);
  const share = pct(d.inside, d.sold);
  return (
    <section aria-labelledby="g-ingreso" className="flex flex-col gap-4">
      <SectionLabel id="g-ingreso">Ingreso</SectionLabel>
      <Card as="section" className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center">
        <div>
          <h3 className="text-[15px] font-semibold text-muted">Adentro</h3>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3"><span className="num text-[52px] leading-none font-bold tracking-tight [font-stretch:110%]">{n(d.inside)}</span><span className="text-[16px] text-muted">de {n(d.sold)} entradas vendidas</span></p>
          <div className="mt-4"><Progress thick value={d.inside} max={Math.max(1, d.sold)} tone="chrome" label={`${share}% de las entradas vendidas ya entraron`} /></div>
          <p className="mt-2 text-[14px] text-muted"><b className="num text-ink">{share}%</b> ya entró{d.capacity ? ` · capacidad ${n(d.capacity)}` : ''}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <Figure label="Últimos 15 minutos" value={`+${n(d.last15)}`} sub={d.last15 ? people(d.last15) : 'Nadie entró'} />
          <Figure label="Pico" value={peak ? bucketLabel(peak.t, 'hora') : '—'} sub={peak ? `${people(peak.ok)} en esa hora` : 'Todavía sin ingresos'} />
          <Figure label="Entraron por la puerta" value={n(d.entered)} sub={d.first ? `Desde las ${time(d.first)}` : 'Todavía nadie'} />
          <Figure label="Rechazados" value={n(d.rejected)} sub={d.reads ? `${pct(d.rejected, d.reads)}% de las lecturas` : 'Ninguno'} />
        </dl>
      </Card>
      <Card as="section">
        <CardTitle>Ingresos {BUCKET_NOUN.hora}</CardTitle>
        <TimeChart label={`Ingresos y rechazos en la puerta ${BUCKET_NOUN.hora}`} bucket="hora" format={(v) => String(v)} axis={(v) => String(Math.round(v))}
          points={series.map((x) => ({ t: x.t, values: [x.ok, x.rejected] }))} series={[{ label: 'Entraron', className: 'bg-chart' }, { label: 'Rechazados', className: 'bg-chart-bad' }]}
          empty="Todavía no entró nadie." />
      </Card>
      {d.byGate.length > 1 && (
        <Card as="section">
          <CardTitle>Por puerta</CardTitle>
          <RankBars label="Ingresos por puerta" rows={d.byGate.map((g) => ({ key: g.name, label: g.name, value: g.ok, display: people(g.ok), sub: g.rejected ? `${n(g.rejected)} ${g.rejected === 1 ? 'rechazado' : 'rechazados'}` : 'Sin rechazos' }))} />
        </Card>
      )}
    </section>
  );
}

function Bar({ b }: { b: GuestBar }) {
  const series = fillSeries(b.byHour, 'hora', (t) => ({ t, amount: 0, count: 0 }), null, b.byHour.length ? b.byHour[b.byHour.length - 1].t : null);
  return (
    <section aria-labelledby="g-barra" className="flex flex-col gap-4">
      <SectionLabel id="g-barra">Barra</SectionLabel>
      <StatGrid>
        <Stat label="Vendido en la barra" value={money(b.total)} sub={`${n(b.sales)} ${b.sales === 1 ? 'venta' : 'ventas'}${b.voided ? ` · ${n(b.voided)} anuladas` : ''}`} />
        <Stat label="Efectivo" value={money(b.cash)} />
        <Stat label="Transferencia" value={money(b.transfer)} />
        <Stat label="Saldo de entradas" value={money(b.wallet)} sub={b.perks ? `Beneficios ${money(b.perks)}` : undefined} />
      </StatGrid>
      <Card as="section">
        <CardTitle>Ventas de barra {BUCKET_NOUN.hora}</CardTitle>
        <TimeChart label={`Ventas de barra ${BUCKET_NOUN.hora}`} bucket="hora" format={money} axis={compactMoney}
          points={series.map((p) => ({ t: p.t, values: [p.amount] }))} series={[{ label: 'Barra', className: 'bg-chart' }]}
          empty="Todavía no se vendió nada en la barra." />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section">
          <CardTitle>Lo más vendido</CardTitle>
          <RankBars label="Productos más vendidos" empty="Todavía no se vendió nada."
            rows={b.byProduct.map((p) => ({ key: p.name, label: p.name, value: p.count, display: `${n(p.count)} u.`, sub: money(p.amount) }))} />
        </Card>
        <Card as="section">
          <CardTitle>Por barra</CardTitle>
          <RankBars label="Ventas por barra" empty="Todavía no se vendió nada."
            rows={b.byBar.map((x) => ({ key: x.name, label: x.name, value: x.amount, display: money(x.amount), sub: `${n(x.count)} ${x.count === 1 ? 'venta' : 'ventas'}` }))} />
        </Card>
      </div>
    </section>
  );
}

function Buyers() {
  const [q, setQ] = useState('');
  const term = useDeferredValue(q);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<GuestBuyersPage | null>(null);
  const [error, setError] = useState('');
  const req = useRef(0);
  const load = useCallback(async (query: string, p: number) => {
    const id = ++req.current;
    const r = await guests.buyers(query, p);
    if (id !== req.current) return;
    if (r.ok) { setData(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { setPage(0); }, [term]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(term, page), term ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [term, page, load]);
  const pages = data ? Math.max(1, Math.ceil(data.total / BUYERS_PAGE)) : 1;
  return (
    <section aria-labelledby="g-compradores" className="flex flex-col gap-4">
      <SectionLabel id="g-compradores" right={data ? <span className="num">{n(data.total)} {data.total === 1 ? 'compra' : 'compras'}</span> : undefined}>Compradores</SectionLabel>
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <Field label="Buscar" hint="Datos personales: usalos solo para lo que te pidieron.">
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, DNI, mail o código de compra" autoComplete="off" />
        </Field>
      </form>
      {error && !data && <ErrorState title="No pudimos cargar los compradores." message={error} retry={() => void load(term, page)} />}
      {!data && !error && <SectionSkeleton />}
      {data && (data.rows.length === 0 ? (
        <EmptyState title={term ? 'Nadie coincide con esa búsqueda' : 'Todavía no hay compras pagadas'}>{term ? 'Probá con el DNI o una parte del nombre.' : 'Cada compra pagada de esta fecha aparece acá.'}</EmptyState>
      ) : (
        <ListBox className="!px-0 sm:!px-0">
          <ul aria-label="Compradores">
            {data.rows.map((b) => (
              <li key={b.id} className="grid gap-x-6 gap-y-1 border-b border-line px-4 py-3.5 last:border-0 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,15rem)] md:items-center">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold">{b.name}</p>
                  <p className="text-[13px] text-muted">DNI <span className="code text-ink">{b.dni}</span>{b.code ? <> · Compra <span className="code">{b.code}</span></> : null}</p>
                </div>
                <div className="min-w-0 text-[14px]">
                  <p className="truncate"><a className="underline-offset-4 hover:underline" href={`mailto:${b.email}`}>{b.email}</a></p>
                  <p className="text-muted">{b.phone ? <a className="underline-offset-4 hover:underline" href={`tel:${b.phone}`}>{b.phone}</a> : 'Sin teléfono'}</p>
                </div>
                <div className="text-[13px] text-muted md:text-right">
                  <p><span className="num font-semibold text-ink">{n(b.tickets)}</span> {b.tickets === 1 ? 'entrada' : 'entradas'}{b.types ? ` · ${b.types}` : ''}</p>
                  {b.at && <p>{dateTime(b.at)}</p>}
                </div>
              </li>
            ))}
          </ul>
        </ListBox>
      ))}
      {data && pages > 1 && (
        <nav aria-label="Páginas de compradores" className="flex items-center justify-between gap-3">
          <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
          <span className="num text-[14px] text-muted">Página {page + 1} de {pages}</span>
          <Button size="sm" variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </nav>
      )}
    </section>
  );
}

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-[13px] font-medium text-muted">{label}</dt>
      <dd className="num mt-1 text-[26px] leading-none font-bold">{value}</dd>
      {sub && <dd className="mt-1 text-[13px] text-muted">{sub}</dd>}
    </div>
  );
}
