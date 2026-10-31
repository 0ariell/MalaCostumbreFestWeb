import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audience } from '@/lib/data/supabase/audience';
import { useDB } from '@/lib/data';
import { pct } from '@/lib/domain/money';
import { BUCKET_NOUN, defaultPeriod, fillSeries, periods } from '@/lib/domain/insights';
import { clicksBySection, pageName, scrollFor, type SiteAnalytics } from '@/lib/domain/siteAnalytics';
import { ErrorState } from '@/components/ui/DataState';
import { Card, CardTitle, Stat, StatGrid } from '@/components/ui/primitives';
import { RankBars, Segmented, TimeChart } from '../Charts';
import { PageHeader, SectionSkeleton } from './shared';
import { useLiveRefresh } from '@/lib/realtime/changes';

const n = (v: number) => v.toLocaleString('es-AR');
const people = (v: number) => `${n(v)} ${v === 1 ? 'persona' : 'personas'}`;
const DEVICE: Record<string, string> = { celular: 'Celular', tablet: 'Tablet', compu: 'Computadora', otro: 'Otro' };

/**
 * Analíticas de la web (dueños): cuánta gente entra, de dónde llega, qué mira, dónde toca y cuántos terminan comprando.
 * Medición propia, sin Google: no cuenta al equipo. Se actualiza sola cada 30 segundos.
 */
export default function Analiticas() {
  const eventDate = useDB((db) => db.event.date);
  const periodList = useMemo(() => periods(eventDate, Date.now(), 'plata'), [eventDate]);
  const [period, setPeriod] = useState(() => defaultPeriod(periodList, '7d'));
  const [data, setData] = useState<SiteAnalytics | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState('/');
  const [now, setNow] = useState(() => Date.now());

  const span = useCallback(() => periods(eventDate, Date.now(), 'plata').find((x) => x.id === period) ?? periodList[0], [eventDate, period, periodList]);
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    const p = span();
    const r = await audience.analytics(p.from, p.to, p.bucket);
    if (mine !== request.current) return;
    if (r.ok) { setData(r.value); setError(''); } else setError(r.error);
    setNow(Date.now());
  }, [span]);
  useEffect(() => { setData(null); void load(); }, [load]);
  // Las visitas se cuentan cada 15 s (son muchas: no avisan una por una); las compras, al instante.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15_000);
    return () => clearInterval(id);
  }, [load]);
  useLiveRefresh(['orders'], () => { void load(); }, 15_000);

  const p = span();
  const clickPages = useMemo(() => {
    if (!data) return [];
    const paths = [...new Set(data.clicksTop.map((c) => c.path))];
    return paths.sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : 0));
  }, [data]);
  const activePage = clickPages.includes(page) ? page : clickPages[0] ?? '/';

  return (
    <>
      <PageHeader title="Analíticas de la web">
        {data && <p className="flex items-center gap-2 text-[15px] text-muted" role="status"><span className={`size-2.5 rounded-full ${data.live ? 'bg-ok' : 'bg-line-strong'}`} aria-hidden /><b className="num text-ink">{people(data.live)}</b> en la web ahora</p>}
      </PageHeader>
      <div className="mb-5"><Segmented label="Período" value={period} onChange={setPeriod} options={periodList.map((x) => ({ id: x.id, label: x.short }))} /></div>

      {error && !data && <ErrorState title="No pudimos cargar las analíticas." message={error} retry={() => void load()} />}
      {!data && !error && <SectionSkeleton />}

      {data && (
        <div className="flex flex-col gap-6">
          <StatGrid>
            <Stat label="Personas que entraron" value={n(data.visitors)} sub={`${n(data.sessions)} ${data.sessions === 1 ? 'visita' : 'visitas'} · ${n(data.signedIn)} con su cuenta`} />
            <Stat label="Páginas vistas" value={n(data.views)} sub={data.sessions ? `${(data.views / data.sessions).toLocaleString('es-AR', { maximumFractionDigits: 1 })} por visita` : 'Sin visitas'} />
            <Stat label="Clics" value={n(data.clicks)} sub={data.visitors ? `${(data.clicks / data.visitors).toLocaleString('es-AR', { maximumFractionDigits: 1 })} por persona` : 'Sin clics'} />
            <Stat label="Compras" value={n(data.funnel.purchases)} tone={data.funnel.purchases ? 'ok' : undefined} sub={data.visitors ? `${pct(data.funnel.buyers, data.visitors)}% de los que entraron compró` : 'En este período'} />
          </StatGrid>

          <Card as="section">
            <CardTitle>Personas en la web {BUCKET_NOUN[p.bucket]}</CardTitle>
            <TimeChart label={`Personas que entraron a la web ${BUCKET_NOUN[p.bucket]}`} bucket={p.bucket} format={(v) => people(v)} axis={(v) => String(Math.round(v))}
              points={fillSeries(data.series, p.bucket, (t) => ({ t, visitors: 0, views: 0 }), p.from, p.to, now).map((x) => ({ t: x.t, values: [x.visitors] }))}
              series={[{ label: 'Personas', className: 'bg-chart' }]} empty="Todavía nadie entró en este período." />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card as="section">
              <CardTitle>De la visita a la compra</CardTitle>
              <RankBars label="Embudo de compra" max={Math.max(1, data.funnel.entered)} empty="Todavía nadie entró en este período."
                rows={data.visitors ? [
                  { key: 'entraron', label: 'Entraron a la web', value: data.funnel.entered, display: people(data.funnel.entered) },
                  { key: 'eligieron', label: 'Eligieron una entrada', value: data.funnel.picked, display: people(data.funnel.picked), sub: `${pct(data.funnel.picked, data.funnel.entered)}% de los que entraron` },
                  { key: 'checkout', label: 'Llegaron a pagar', value: data.funnel.checkout, display: people(data.funnel.checkout), sub: `${pct(data.funnel.checkout, data.funnel.entered)}% de los que entraron` },
                  { key: 'compraron', label: 'Compraron', value: data.funnel.buyers, display: people(data.funnel.buyers), className: 'bg-ok', sub: `${n(data.funnel.purchases)} ${data.funnel.purchases === 1 ? 'compra pagada' : 'compras pagadas'} (también por link de pública o transferencia)` },
                ] : []} />
            </Card>
            <Card as="section">
              <CardTitle>De dónde llegan</CardTitle>
              <RankBars label="De dónde llegan" empty="Todavía no hay visitas en este período."
                rows={data.sources.map((s) => ({ key: s.name, label: s.name, value: s.visits, display: `${n(s.visits)} ${s.visits === 1 ? 'visita' : 'visitas'}`, sub: s.name === 'Directo' ? 'Escribieron la dirección, un link sin origen o desde la app de Instagram' : undefined }))} />
            </Card>
          </div>

          <Card as="section">
            <CardTitle>Dónde hacen clic</CardTitle>
            {clickPages.length > 1 && <div className="mb-4"><Segmented label="Página" value={activePage} onChange={setPage} options={clickPages.map((x) => ({ id: x, label: pageName(x) }))} /></div>}
            <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
              <div>
                <h3 className="mb-3 text-[15px] font-semibold text-muted">Por parte de la página</h3>
                <RankBars label="Clics por parte de la página" empty="Todavía nadie tocó nada en este período."
                  rows={clicksBySection(data.clicksTop.filter((c) => c.path === activePage)).map((s) => ({ key: s.name, label: s.name, value: s.clicks, display: `${n(s.clicks)} ${s.clicks === 1 ? 'clic' : 'clics'}` }))} />
              </div>
              <div>
                <h3 className="mb-3 text-[15px] font-semibold text-muted">Botones y links</h3>
                <RankBars label="Clics por botón o link" limit={8} empty="Todavía nadie tocó nada en este período."
                  rows={data.clicksTop.filter((c) => c.path === activePage).map((c) => ({ key: `${c.target}·${c.section}`, label: c.target, value: c.clicks, display: `${n(c.clicks)} ${c.clicks === 1 ? 'clic' : 'clics'}`, sub: `${c.section ? `${c.section} · ` : ''}${people(c.visitors)}` }))} />
              </div>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card as="section">
              <CardTitle>Hasta dónde bajan en la portada</CardTitle>
              <RankBars label="Hasta dónde bajan en la portada" max={100} empty="Todavía nadie vio la portada en este período."
                rows={(() => { const home = data.pages.find((x) => x.path === '/'); return home ? scrollFor(data.scroll, '/', home.visitors).map((s) => ({ key: String(s.step), label: s.step === 100 ? 'Hasta el final' : `${s.step}% de la página`, value: Math.round(s.share * 100), display: `${Math.round(s.share * 100)}%`, sub: people(s.visitors) })) : []; })()} />
            </Card>
            <Card as="section">
              <CardTitle>Desde qué dispositivo</CardTitle>
              <RankBars label="Dispositivos" empty="Todavía no hay visitas en este período."
                rows={Object.entries(data.devices).sort((a, b) => b[1] - a[1]).map(([k, v]) => { const total = Object.values(data.devices).reduce((a, b) => a + b, 0); return { key: k, label: DEVICE[k] ?? k, value: v, display: `${pct(v, total)}%`, sub: people(v) }; })} />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card as="section">
              <CardTitle>Páginas más vistas</CardTitle>
              <RankBars label="Páginas más vistas" limit={8} empty="Todavía no hay visitas en este período."
                rows={data.pages.map((x) => ({ key: x.path, label: pageName(x.path), value: x.views, display: `${n(x.views)} ${x.views === 1 ? 'vista' : 'vistas'}`, sub: `${x.path} · ${people(x.visitors)}` }))} />
            </Card>
            <Card as="section">
              <CardTitle>Por dónde entran</CardTitle>
              <RankBars label="Primera página de cada visita" empty="Todavía no hay visitas en este período."
                rows={data.landings.map((x) => ({ key: x.path, label: pageName(x.path), value: x.visits, display: `${n(x.visits)} ${x.visits === 1 ? 'visita' : 'visitas'}`, sub: x.path }))} />
            </Card>
          </div>

          <p className="max-w-[70ch] text-[14px] text-muted">
            Medimos nosotros, sin Google ni cookies de otras empresas. No contamos a la gente del equipo. Cada navegador es anónimo,
            salvo que la persona haya ingresado con su cuenta: ahí su última visita aparece en Usuarios registrados.
          </p>
        </div>
      )}
    </>
  );
}
