import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { guests, BUYERS_PAGE, type GuestErrorKind } from '@/lib/data/supabase/guests';
import { longDate } from '@/lib/data/supabase/events';
import type { BuyerField, GuestBar, GuestBuyersPage, GuestDoor, GuestPoint, GuestRow, GuestSales, GuestView } from '@/lib/domain/guest';
import { BUCKET_NOUN, fillSeries, peakOf, bucketLabel } from '@/lib/domain/insights';
import { compactMoney, dateTime, money, pct, time } from '@/lib/domain/money';
import { Badge, Card, CardTitle, EmptyState, Field, ListBox, Progress, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { RankBars, TimeChart } from '../Charts';
import { PageHeader, SectionSkeleton } from './shared';

/**
 * "Lo que podés ver": el inicio del invitado (el dueño del lugar, un socio, un sponsor: gente que no hizo el sistema).
 * Solo mirar, de una sola fecha, y solo los bloques que un dueño le prendió.
 * Todo sale de guest_view / guest_buyers: la base vuelve a verificar el acceso en cada pedido (la pantalla no es la barrera).
 * Reglas (DESIGN.md · "Personas de afuera"): cada número con rótulo y unidad, nada vacío sin explicar por qué,
 * y si la base dice que ya no tiene acceso, se borra lo que estaba a la vista (nunca se muestran datos viejos de algo que ya no puede ver).
 */
const REFRESH_MS = 60_000;
const n = (v: number) => v.toLocaleString('es-AR');
const people = (v: number) => `${n(v)} ${v === 1 ? 'persona' : 'personas'}`;
const TITLE = 'Lo que podés ver';

export default function Invitado() {
  const [view, setView] = useState<GuestView | null>(null);
  const [failure, setFailure] = useState<{ kind: GuestErrorKind; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const load = useCallback(async () => {
    setBusy(true);
    const r = await guests.view();
    setBusy(false);
    if (r.ok) { setView(r.value); setFailure(null); setAt(Date.now()); return; }
    setFailure({ kind: r.kind, error: r.error });
    // Sin acceso o sin sesión, lo que estaba a la vista se saca: no se siguen mostrando datos que ya no puede ver.
    if (r.kind === 'acceso' || r.kind === 'sesion') setView(null);
  }, []);
  useEffect(() => {
    void load();
    // Se actualiza solo cada minuto mientras la pantalla está a la vista (también si le sacaron el acceso: si se lo
    // devuelven, aparece solo), y apenas vuelve internet.
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    const online = () => void load();
    window.addEventListener('online', online);
    return () => { window.clearInterval(timer); window.removeEventListener('online', online); };
  }, [load]);

  if (!view) return (
    <>
      <PageHeader title={TITLE} description="" />
      {!failure ? <SectionSkeleton /> : <Failure kind={failure.kind} error={failure.error} busy={busy} retry={() => void load()} />}
    </>
  );

  const e = view.event;
  const none = view.scopes.length === 0;
  const when = longDate(e.startsAt);
  return (
    <>
      <PageHeader title={TITLE} description={<>
        <span className="font-medium text-ink">{e.name}</span>{when ? ` · ${when}` : ''}{e.venue ? ` · ${e.venue}` : ''}.{' '}
        Es solo para mirar: ves lo que te habilitó quien te invitó{none ? '' : ', y se actualiza solo cada minuto'}.
      </>}>
        <span className="flex items-center gap-3 text-[13px] text-muted">
          {at && <span aria-live="polite">Actualizado a las {time(new Date(at).toISOString())}</span>}
          <Button size="sm" variant="ghost" loading={busy} onClick={() => void load()}>{none ? 'Volver a mirar' : 'Actualizar'}</Button>
        </span>
      </PageHeader>
      {failure && (
        <p role="alert" className="mb-5 rounded-[var(--radius-ctl)] bg-warn/12 px-4 py-2.5 text-[15px] text-warn-ink">
          {failure.kind === 'red'
            ? <>Sin conexión. Estos son los datos de las {at ? time(new Date(at).toISOString()) : 'última vez'}: se actualizan solos cuando vuelva internet.</>
            : <>No pudimos actualizar ({failure.error.replace(/\.$/, '')}). Estos son los datos de las {at ? time(new Date(at).toISOString()) : 'última vez'}.</>}
        </p>
      )}
      {none ? (
        <EmptyState title="Todavía no te habilitaron ningún dato de esta fecha">
          Pedíselo a quien te invitó. Apenas te lo habilite, aparece acá solo (no hace falta que recargues).
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          {view.sales && <Sales s={view.sales} />}
          {view.door && <Door d={view.door} />}
          {view.bar && <Bar b={view.bar} />}
          {/* Si cambian los datos personales que puede ver, la lista arranca de nuevo con las columnas nuevas. */}
          {view.scopes.includes('compradores') && <Buyers key={view.details.filter((d) => d.startsWith('comp_')).join()} refresh={at} />}
        </div>
      )}
    </>
  );
}

/** Lo que pasó y qué hacer, según el tipo de error (sin datos a la vista). */
function Failure({ kind, error, busy, retry }: { kind: GuestErrorKind; error: string; busy: boolean; retry: () => void }) {
  if (kind === 'acceso') return (
    <EmptyState title="No tenés acceso a esta fecha" action={
      <div className="flex flex-wrap justify-center gap-2">
        <LinkButton href="/panel/fechas" variant="secondary">Ver mis fechas</LinkButton>
        <Button variant="ghost" loading={busy} onClick={retry}>Volver a mirar</Button>
      </div>
    }>
      Puede que te hayan sacado el acceso, o que la invitación sea para otra fecha. Si te parece un error, pedíselo a quien te invitó: si te lo devuelven, esta pantalla se actualiza sola.
    </EmptyState>
  );
  if (kind === 'sesion') return (
    <EmptyState title="Tu sesión venció" action={<LinkButton href="/login?next=%2Fpanel" variant="primary">Volver a ingresar</LinkButton>}>
      Por seguridad, cada tanto hay que volver a ingresar con tu mail y tu contraseña.
    </EmptyState>
  );
  if (kind === 'red') return <ErrorState title="Sin conexión" message="No pudimos traer los datos. Revisá tu internet: apenas vuelva, lo intentamos de nuevo solos." retry={retry} />;
  return <ErrorState title="No pudimos cargar los datos." message={error} retry={retry} />;
}

/** "1 vendida" / "3 vendidas" */
const count = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;

function Sales({ s }: { s: GuestSales }) {
  // Sin "Plata" no llega ningún monto: todo se cuenta en cantidades (y no aparece ningún signo $).
  const m = s.money;
  const byDay = fillSeries(s.byDay, 'dia', (t): GuestPoint => ({ t, count: 0 }), null, s.byDay.length ? s.byDay[s.byDay.length - 1].t : null);
  const peopleSub = (r: GuestRow) => (r.people != null && r.people > r.count ? ` · ${people(r.people)}` : '');
  // Lo que explica el recaudado: lo cobrado fuera de la web está incluido; lo devuelto ya está descontado.
  const moneyNotes = m ? [m.outside ? `Incluye ${money(m.outside)} cobrados fuera de la web` : '', m.refunded ? `Ya descuenta ${money(m.refunded)} devueltos` : ''].filter(Boolean) : [];
  const empty = s.orders === 0;
  return (
    <section aria-labelledby="g-ventas" className="flex flex-col gap-4">
      <SectionLabel id="g-ventas">Ventas</SectionLabel>
      <StatGrid>
        {m && <Stat label="Recaudado" value={money(m.gross)} sub={moneyNotes.length ? moneyNotes.join(' · ') : 'Entradas pagadas'} />}
        <Stat label="Entradas vendidas" value={n(s.sold)} sub={s.quota ? `de ${n(s.quota)} en total` : undefined}>
          {s.quota > 0 && <Progress value={s.sold} max={s.quota} tone="chrome" label={`${pct(s.sold, s.quota)}% del total vendido`} />}
        </Stat>
        <Stat label="Compras" value={n(s.orders)} sub={s.last ? `Última: ${dateTime(s.last)}` : 'Todavía ninguna'} />
      </StatGrid>
      {empty ? (
        <EmptyState title="Todavía no hay ventas">Apenas alguien compre una entrada, la vas a ver acá: por día, por tipo de entrada y por pública.</EmptyState>
      ) : (
        <>
          <Card as="section">
            <CardTitle>{m ? 'Plata de las ventas' : 'Compras'} {BUCKET_NOUN.dia}</CardTitle>
            {m
              ? <TimeChart label={`Plata de las ventas ${BUCKET_NOUN.dia}`} bucket="dia" format={money} axis={compactMoney}
                  points={byDay.map((p) => ({ t: p.t, values: [p.amount ?? 0] }))} series={[{ label: 'Ventas', className: 'bg-chart' }]} empty="Todavía no hay ventas." />
              : <TimeChart label={`Compras ${BUCKET_NOUN.dia}`} bucket="dia" format={(v) => count(v, 'compra', 'compras')} axis={(v) => String(Math.round(v))}
                  points={byDay.map((p) => ({ t: p.t, values: [p.count] }))} series={[{ label: 'Compras', className: 'bg-chart' }]} empty="Todavía no hay ventas." />}
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card as="section">
              <CardTitle>Por tipo de entrada</CardTitle>
              <RankBars label="Ventas por tipo de entrada" empty="Todavía no hay ventas."
                rows={s.byType.map((t) => ({
                  key: `${t.name}-${t.vip}`, label: <>{t.name}{t.vip && <span className="ml-2"><Badge tone="vio">VIP</Badge></span>}</>,
                  ...(m ? { value: t.amount ?? 0, display: money(t.amount ?? 0), sub: `${count(t.count, 'vendida', 'vendidas')}${peopleSub(t)}` }
                    : { value: t.count, display: count(t.count, 'vendida', 'vendidas'), sub: t.people != null && t.people > t.count ? people(t.people) : undefined }),
                }))} />
            </Card>
            <Card as="section">
              <CardTitle>Por pública (quién vendió)</CardTitle>
              <RankBars label="Ventas por pública" empty="Todavía no hay ventas."
                rows={s.byPromoter.map((p) => ({
                  key: p.name, label: p.name,
                  ...(m ? { value: p.amount ?? 0, display: money(p.amount ?? 0), sub: `${count(p.count, 'compra', 'compras')}${peopleSub(p)}` }
                    : { value: p.count, display: count(p.count, 'compra', 'compras'), sub: p.people != null ? people(p.people) : undefined }),
                }))} />
            </Card>
          </div>
        </>
      )}
    </section>
  );
}

function Door({ d }: { d: GuestDoor }) {
  const byHour = d.byHour;
  const series = byHour ? fillSeries(byHour, 'hora', (t) => ({ t, ok: 0, rejected: 0 }), null, byHour.length ? byHour[byHour.length - 1].t : null) : [];
  const withRejected = !!byHour?.some((x) => x.rejected != null);
  const peak = byHour ? peakOf(series, (x) => x.ok) : null;
  const share = pct(d.inside, d.sold);
  const g = d.gates;
  // Antes de la noche no hay nada que mostrar: un solo aviso en vez de ceros, 0 % y gráficos vacíos.
  const started = d.entered > 0 || d.inside > 0 || (g?.reads ?? 0) > 0 || !!d.first;
  return (
    <section aria-labelledby="g-ingreso" className="flex flex-col gap-4">
      <SectionLabel id="g-ingreso">Ingreso</SectionLabel>
      {!started ? (
        <EmptyState title="Todavía no empezó el ingreso">
          {d.sold ? `Hay ${count(d.sold, 'entrada vendida', 'entradas vendidas')}. ` : ''}La noche de la fiesta, cuando abra la puerta, acá vas a ver cuánta gente entra{byHour ? ', hora por hora' : ''}.
        </EmptyState>
      ) : (
        <>
          <Card as="section" className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <h3 className="text-[15px] font-semibold text-muted">Adentro</h3>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-3"><span className="num text-[52px] leading-none font-bold tracking-tight [font-stretch:110%]">{n(d.inside)}</span><span className="text-[16px] text-muted">de {count(d.sold, 'entrada vendida', 'entradas vendidas')}</span></p>
              <div className="mt-4"><Progress thick value={d.inside} max={Math.max(1, d.sold)} tone="chrome" label={`${share}% de las entradas vendidas ya entraron`} /></div>
              <p className="mt-2 text-[14px] text-muted"><b className="num text-ink">{share}%</b> ya entró{d.capacity ? ` · capacidad del lugar: ${people(d.capacity)}` : ''}</p>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
              <Figure label="Últimos 15 minutos" value={`+${n(d.last15)}`} sub={d.last15 ? people(d.last15) : 'Nadie entró'} />
              {byHour
                ? <Figure label="Hora pico" value={peak ? bucketLabel(peak.t, 'hora') : '—'} sub={peak ? `${people(peak.ok)} en esa hora` : 'Todavía sin ingresos'} />
                : <Figure label="Último ingreso" value={d.last ? time(d.last) : '—'} sub={d.last ? 'Último QR que pasó en la puerta' : 'Todavía nadie'} />}
              <Figure label="Pasaron por la puerta" value={n(d.entered)} sub={d.first ? `Personas, desde las ${time(d.first)}` : 'Todavía nadie'} />
              {g
                ? <Figure label="Rechazados" value={n(g.rejected)} sub={g.reads ? `${pct(g.rejected, g.reads)}% de los QR leídos` : 'Ninguno'} />
                : <Figure label="Falta entrar" value={n(Math.max(0, d.sold - d.inside))} sub="Vendidas que todavía no entraron" />}
            </dl>
          </Card>
          {byHour && (
            <Card as="section">
              <CardTitle>Ingresos {BUCKET_NOUN.hora}</CardTitle>
              <TimeChart label={withRejected ? `Ingresos y rechazos en la puerta ${BUCKET_NOUN.hora}` : `Ingresos en la puerta ${BUCKET_NOUN.hora}`} bucket="hora" format={(v) => people(v)} axis={(v) => String(Math.round(v))}
                points={series.map((x) => ({ t: x.t, values: withRejected ? [x.ok, x.rejected ?? 0] : [x.ok] }))}
                series={withRejected ? [{ label: 'Entraron', className: 'bg-chart' }, { label: 'Rechazados', className: 'bg-chart-bad' }] : [{ label: 'Entraron', className: 'bg-chart' }]}
                empty="Todavía no entró nadie." />
            </Card>
          )}
          {g && g.reads > 0 && (
            <Card as="section">
              <CardTitle>Por puerta</CardTitle>
              <RankBars label="Ingresos por puerta" empty="Todavía no se leyó ningún QR."
                rows={g.byGate.map((x) => ({ key: x.name, label: x.name, value: x.ok, display: people(x.ok), sub: x.rejected ? count(x.rejected, 'rechazado', 'rechazados') : 'Sin rechazos' }))} />
              <p className="mt-4 text-[13px] text-muted">{count(g.reads, 'QR leído', 'QR leídos')} en total{g.offline ? ` · ${count(g.offline, 'se leyó sin internet y se cargó después', 'se leyeron sin internet y se cargaron después')}` : ''}.</p>
            </Card>
          )}
        </>
      )}
    </section>
  );
}

function Bar({ b }: { b: GuestBar }) {
  // Sin "Plata" no llega ningún monto de la barra: cantidades de ventas y de productos.
  const plata = b.total != null;
  const byHour = b.byHour;
  const series = byHour ? fillSeries(byHour, 'hora', (t): GuestPoint => ({ t, count: 0 }), null, byHour.length ? byHour[byHour.length - 1].t : null) : [];
  const pay = b.payments;
  const total = b.total ?? 0;
  const share = (v: number) => (total > 0 ? `${pct(v, total)}% de lo vendido` : undefined);
  const sales = `${count(b.sales, 'venta', 'ventas')}${b.voided ? ` · ${count(b.voided, 'anulada', 'anuladas')}` : ''}`;
  const empty = b.sales === 0 && b.voided === 0;
  return (
    <section aria-labelledby="g-barra" className="flex flex-col gap-4">
      <SectionLabel id="g-barra">Barra</SectionLabel>
      {empty ? (
        <EmptyState title="Todavía no se vendió nada en la barra">Las ventas de la barra aparecen acá durante la noche{plata ? ', con la plata de cada una' : ''}.</EmptyState>
      ) : (
        <>
          <StatGrid>
            {plata
              ? <Stat label="Vendido en la barra" value={money(total)} sub={sales} />
              : <Stat label="Ventas en la barra" value={n(b.sales)} sub={b.voided ? count(b.voided, 'anulada', 'anuladas') : 'Ninguna anulada'} />}
            {pay && <Stat label="Efectivo" value={money(pay.cash)} sub={share(pay.cash)} />}
            {pay && <Stat label="Transferencia" value={money(pay.transfer)} sub={share(pay.transfer)} />}
            {pay && <Stat label="Saldo precargado" value={money(pay.wallet)} sub={`Consumo que venía con la entrada${pay.perks ? ` · además, ${money(pay.perks)} en regalos y descuentos` : ''}`} />}
          </StatGrid>
          {byHour && (
            <Card as="section">
              <CardTitle>{plata ? 'Plata de la barra' : 'Ventas de barra'} {BUCKET_NOUN.hora}</CardTitle>
              {plata
                ? <TimeChart label={`Plata de la barra ${BUCKET_NOUN.hora}`} bucket="hora" format={money} axis={compactMoney}
                    points={series.map((p) => ({ t: p.t, values: [p.amount ?? 0] }))} series={[{ label: 'Barra', className: 'bg-chart' }]} empty="Todavía no se vendió nada en la barra." />
                : <TimeChart label={`Ventas de barra ${BUCKET_NOUN.hora}`} bucket="hora" format={(v) => count(v, 'venta', 'ventas')} axis={(v) => String(Math.round(v))}
                    points={series.map((p) => ({ t: p.t, values: [p.count] }))} series={[{ label: 'Ventas', className: 'bg-chart' }]} empty="Todavía no se vendió nada en la barra." />}
            </Card>
          )}
          {(b.byProduct || b.byBar) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {b.byProduct && (
                <Card as="section">
                  <CardTitle>Lo más vendido</CardTitle>
                  <RankBars label="Productos más vendidos" empty="Todavía no se vendió nada."
                    rows={b.byProduct.map((p) => ({ key: p.name, label: p.name, value: p.count, display: count(p.count, 'unidad', 'unidades'), sub: p.amount != null ? money(p.amount) : undefined }))} />
                </Card>
              )}
              {b.byBar && (
                <Card as="section">
                  <CardTitle>Por barra</CardTitle>
                  <RankBars label="Ventas por barra" empty="Todavía no se vendió nada."
                    rows={b.byBar.map((x) => (x.amount != null
                      ? { key: x.name, label: x.name, value: x.amount, display: money(x.amount), sub: count(x.count, 'venta', 'ventas') }
                      : { key: x.name, label: x.name, value: x.count, display: count(x.count, 'venta', 'ventas') }))} />
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Buyers({ refresh }: { refresh: number | null }) {
  const [q, setQ] = useState('');
  const term = useDeferredValue(q.trim());
  const [page, setPage] = useState(0);
  const [data, setData] = useState<GuestBuyersPage | null>(null);
  const [failure, setFailure] = useState<{ kind: GuestErrorKind; error: string } | null>(null);
  const req = useRef(0);
  const top = useRef<HTMLElement>(null);
  const load = useCallback(async (query: string, p: number) => {
    const id = ++req.current;
    const r = await guests.buyers(query, p);
    if (id !== req.current) return;
    if (r.ok) { setData(r.value); setFailure(null); return; }
    setFailure({ kind: r.kind, error: r.error });
    if (r.kind === 'acceso' || r.kind === 'sesion') setData(null);
  }, []);
  useEffect(() => { setPage(0); }, [term]);
  // También se vuelve a pedir cada vez que se actualiza la pantalla (cada minuto o con "Actualizar").
  useEffect(() => {
    const t = window.setTimeout(() => void load(term, page), term ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [term, page, refresh, load]);
  const go = (p: number) => { setPage(p); top.current?.scrollIntoView({ block: 'start' }); };
  const pages = data ? Math.max(1, Math.ceil(data.total / BUYERS_PAGE)) : 1;
  // Solo los datos personales que el dueño prendió llegan de la base: las columnas y el buscador se arman con esos.
  const fields = data?.fields ?? [];
  const has = (f: BuyerField) => fields.includes(f);
  const personal = fields.length > 0;
  const contact = has('email') || has('phone');
  const what = searchHint(fields, false);
  // Sin ninguna compra todavía, no hay nada para buscar: solo el aviso.
  const nothingYet = !!data && data.total === 0 && !term;
  return (
    <section ref={top} aria-labelledby="g-compradores" className="flex scroll-mt-24 flex-col gap-4">
      <SectionLabel id="g-compradores" right={data && !nothingYet ? <span className="num">{term ? count(data.total, 'resultado', 'resultados') : count(data.total, 'compra pagada', 'compras pagadas')}</span> : undefined}>Compradores</SectionLabel>
      {failure?.kind === 'acceso' && !data ? (
        <EmptyState title="Ya no podés ver los compradores">Quien te invitó cambió lo que podés ver. Si te parece un error, pedíselo de nuevo.</EmptyState>
      ) : failure && !data ? (
        <ErrorState title={failure.kind === 'red' ? 'Sin conexión' : 'No pudimos cargar los compradores.'} message={failure.error} retry={() => void load(term, page)} />
      ) : !data ? <SectionSkeleton /> : nothingYet ? (
        <EmptyState title="Todavía no hay compras pagadas">Cada compra pagada de esta fecha aparece acá{personal ? ', con los datos que te habilitaron' : ', con su código'}.</EmptyState>
      ) : (
        <>
          <form role="search" onSubmit={(e) => e.preventDefault()}>
            <Field label="Buscar compradores" hint={<>Por {what}.{personal ? ' Son datos personales: usalos solo para lo que te pidieron.' : ''}</>}>
              <input className="input" type="search" name="buscar" value={q} onChange={(e) => setQ(e.target.value)} placeholder={has('name') ? 'Ej.: Lucía o MC-12345' : 'Ej.: MC-12345'} autoComplete="off" spellCheck={false} />
            </Field>
          </form>
          {failure && <p role="status" className="text-[14px] text-warn-ink">No pudimos actualizar la lista: {failure.error}</p>}
          {data.rows.length === 0 ? (
            <EmptyState title={`Nadie coincide con “${term}”`} action={<Button size="sm" variant="secondary" onClick={() => setQ('')}>Borrar la búsqueda</Button>}>
              Probá con {what.replace(/ o /, ' o con ')}.
            </EmptyState>
          ) : (
            <ListBox className="!px-0 sm:!px-0">
              <ul aria-label="Compradores">
                {data.rows.map((b) => (
                  <li key={b.id} className={`grid gap-x-6 gap-y-1 border-b border-line px-4 py-3.5 last:border-0 sm:px-5 md:items-center ${contact ? 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,15rem)]' : 'md:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]'}`}>
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold">{has('name') ? (b.name || 'Sin nombre') : <>Compra <span className="code">{b.code || '—'}</span></>}</p>
                      {(has('dni') || (has('name') && b.code)) && (
                        <p className="text-[13px] text-muted">
                          {has('dni') && <>DNI <span className="code text-ink">{b.dni || '—'}</span></>}
                          {has('dni') && has('name') && b.code ? ' · ' : null}
                          {has('name') && b.code ? <>Compra <span className="code">{b.code}</span></> : null}
                        </p>
                      )}
                    </div>
                    {contact && (
                      <div className="min-w-0 text-[14px]">
                        {has('email') && <p className="truncate">{b.email ? <a className="underline-offset-4 hover:underline" href={`mailto:${b.email}`}>{b.email}</a> : <span className="text-muted">Sin mail</span>}</p>}
                        {has('phone') && <p className="text-muted">{b.phone ? <a className="underline-offset-4 hover:underline" href={`tel:${b.phone}`}>{b.phone}</a> : 'Sin teléfono'}</p>}
                      </div>
                    )}
                    <div className="text-[13px] text-muted md:text-right">
                      <p><span className="num font-semibold text-ink">{n(b.tickets)}</span> {b.tickets === 1 ? 'entrada' : 'entradas'}{b.types ? ` · ${b.types}` : ''}</p>
                      {b.at && <p>Pagada el {dateTime(b.at)}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </ListBox>
          )}
          {pages > 1 && (
            <nav aria-label="Páginas de compradores" className="flex items-center justify-between gap-3">
              <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => go(page - 1)}>Anterior</Button>
              <span className="num text-[14px] text-muted" aria-live="polite">Página {page + 1} de {pages}</span>
              <Button size="sm" variant="secondary" disabled={page + 1 >= pages} onClick={() => go(page + 1)}>Siguiente</Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

const FIELD_NOUN: Record<BuyerField, string> = { name: 'nombre', dni: 'DNI', email: 'mail', phone: 'teléfono' };
/** "nombre, DNI o código de compra": solo lo que se puede buscar (con mayúscula inicial si `cap`). */
function searchHint(fields: BuyerField[], cap = true) {
  const parts = [...fields.map((f) => FIELD_NOUN[f]), 'código de compra'];
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} o ${parts[parts.length - 1]}`;
  return cap ? text.charAt(0).toUpperCase() + text.slice(1) : text;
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
