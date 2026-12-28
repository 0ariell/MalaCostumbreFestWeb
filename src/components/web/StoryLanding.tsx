import { isExtra } from '@/lib/domain/extras';
import { isSellable } from '@/lib/domain/batches';
import type { DB } from '@/lib/domain/types';
import { featuresOf } from '@/lib/domain/eventFeatures';
import { faqFor } from '@/config/event';
import { BrandLogoSources, isBrandLogo } from '@/components/ui/BrandLogo';
import { Suspense, lazy, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SiteIdentity } from '@/config/siteIdentity';
import type { LayoutBlock, WebLayout } from '@/lib/domain/webLayout';
import { Icon } from '@/components/ui/Icon';
import { LoadingState } from '@/components/ui/LoadingState';
import { withBoundary } from '@/lib/monitoring';
import { useTickets, type Line } from './useTickets';
import { remoteStore } from '@/lib/data/supabase/store';
import { ChapterRail, Pill } from './ui';
import { CartBar } from './CartBar';
import { isSiteGateActive, siteGateDeadline } from '@/lib/domain/siteGate';
import { eventMetadata, gateMetadata } from '@/lib/domain/gatePreview';
import { activeEventId } from '@/config/supabase';
import { BASE_TEXTS, baseLook, cachedPublished, defaultChapters, fetchPublished, isEditorPreview, isEmptyPub, loadFull, prefetchedNow, sectionOn, type ChapterStep, type Published, type WebLook } from './webLook';
import { NightPicker, flyerDate, usePublicEvents } from './NightPicker';
import { extras, type Tk } from './landing/comun';
import { Batches, planOf, vipForGroups, vipOffer, vipSummary, vipTab, Vip, Night, MapButton } from './landing/Ventas';
import { CoverLogo, Cover, Countdown } from './landing/Portada';
import { DesktopLanding, NightStrip, FlyerAtmosphere } from './landing/Escritorio';

const WebGateScreen = lazy(() => import('./WebGateScreen'));

const GalleryChapter = lazy(() => extras().then((m) => ({ default: m.GalleryChapter })));
const LineupChapter = lazy(() => extras().then((m) => ({ default: m.LineupChapter })));
const PostSections = lazy(() => extras().then((m) => ({ default: m.PostSections })));
const FaqSection = lazy(() => extras().then((m) => ({ default: m.FaqSection })));
const VisualPage = lazy(() => import('./VisualPage'));

const EDITOR = isEditorPreview();

/**
 * Lo publicado en "Editar la web" para la fecha que se muestra. Arranca con la copia de la última visita y espera un
 * momento a lo publicado (en paralelo con el catálogo), así no cambia delante de la gente. Si la red falla, queda la copia
 * o los valores por defecto: nunca frena la compra. En la vista previa del editor manda lo que llega por postMessage.
 */
function useWebLook(eventId: string) {
  const editor = useMemo(isEditorPreview, []);
  // Si lo pedido por index.astro ya llegó vacío (y no hay copia con algo), se decide al instante: la web de siempre.
  const [state, setState] = useState(() => {
    const early = prefetchedNow(eventId);
    return { look: baseLook(), settled: !editor && !!early && isEmptyPub(early.d) && isEmptyPub(cachedPublished(eventId)), inspect: editor };
  });
  useEffect(() => {
    let live = true;
    let seq = 0;
    let custom = false;
    const done = () => { if (live) setState((s) => (s.settled ? s : { ...s, settled: true })); };
    // Nada publicado: la web de siempre, sin bajar nada. Algo publicado: se sanea y se aplica (webLookFull).
    const show = (pub: Published | null, inspect = editor) => {
      const n = ++seq;
      if (isEmptyPub(pub) && !custom) { setState((s) => (s.settled && !s.look.custom ? { ...s, inspect } : { look: baseLook(), settled: true, inspect })); return; }
      custom = !isEmptyPub(pub);
      void loadFull().then((m) => {
        if (!live || n !== seq) return;
        const look = m.lookFrom(pub);
        m.applyLook(look);
        setState({ look, settled: true, inspect });
      }).catch(done);
    };
    const settle = window.setTimeout(done, editor ? 1500 : 1200);
    const cached = cachedPublished(eventId);
    if (!isEmptyPub(cached)) show(cached);
    if (editor) {
      const onMessage = (e: MessageEvent) => {
        if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== 'mc-web-preview') return;
        show({ marca: e.data.marca ?? null, fecha: e.data.fecha ?? null }, e.data.inspect !== false);
      };
      window.addEventListener('message', onMessage);
      // Tocar para elegir, editar texto ahí mismo e ir a lo que enfoca el panel: en su propio archivo, solo acá.
      void import('./editorBridge').then((m) => m.startEditorBridge());
      window.parent.postMessage({ type: 'mc-web-preview-ready' }, location.origin);
      return () => { live = false; window.clearTimeout(settle); window.removeEventListener('message', onMessage); };
    }
    void fetchPublished(eventId).then((pub) => { if (!live) return; if (pub) show(pub); else done(); });
    return () => { live = false; window.clearTimeout(settle); };
  }, [eventId, editor]);
  return { ...state, editor };
}

/**
 * Portada: el flyer de la fiesta en capítulos que se pasan (tocando a la derecha o a la izquierda,
 * deslizando, con el teclado o tocando el nombre del capítulo). Se compra adentro; el carrito es el de
 * toda la web. Lo que apura sale de datos reales: las tandas que ya se agotaron (no se muestra "quedan N").
 * El capítulo actual lo decide lo que se ve (IntersectionObserver), no una animación: la tira no se desfasa.
 * Textos, secciones y estilo: lo publicado en "Editar la web" (useWebLook).
 */
/**
 * La primera vez, mientras llegan las entradas (y lo publicado, que se pide junto), la portada no dibuja nada propio:
 * queda la pantalla de carga del HTML (index.astro) tal cual, sin volver a armarla ni a pedir el logo.
 */
/** ¿Ya vio la entrada en este navegador? De paso, la anota. Sin almacenamiento, cuenta como la primera vez. */
function sawEntry() {
  try { const seen = localStorage.getItem('mc-entrada-vista') === '1'; localStorage.setItem('mc-entrada-vista', '1'); return seen; } catch { return false; }
}
/** Temas de las preguntas de siempre que dependen de la fecha: si manejamos la barra y si hay QR gratis. */
const faqTopics = (db: DB) => ({
  bar: featuresOf(db.settings).bar,
  free: db.batches.some((b) => b.free && db.ticketTypes.some((t) => t.id === b.ticketTypeId && isSellable(t))),
});
let firstPaint: Promise<unknown> | null = null;
let painted = false;
function waitFirstPaint(editor: boolean) {
  firstPaint ??= Promise.all([
    new Promise<void>((resolve) => {
      let unsub = () => {};
      const check = () => { const s = remoteStore.status(); if (s.ready || s.error) { unsub(); resolve(); } };
      unsub = remoteStore.subscribe(check);
      check();
    }),
    !editor && window.__mcWeb ? Promise.race([window.__mcWeb, new Promise((r) => window.setTimeout(r, 1200))]) : null,
  ]).then(() => {
    // Pedido del dueño: dos segundos adicionales para apreciar la carga de entrada.
    // Solo en la portada real y la primera vez en este navegador: quien vuelve ya la vio. Los errores y la vista previa no esperan.
    if (editor || remoteStore.status().error || sawEntry()) return;
    return new Promise<void>((resolve) => window.setTimeout(resolve, 2000));
  });
  return firstPaint;
}

function StoryLanding() {
  const tk = useTickets(EDITOR);
  const db = tk.db;
  const web = useWebLook(activeEventId);
  const gateUntil = siteGateDeadline(db.settings);
  const [now, setNow] = useState(() => Date.now());
  // La cuenta regresiva vive en WebGateScreen: acá solo hace falta enterarse cuando la espera termina (antes la portada
  // entera se volvía a dibujar cada segundo). Se re-arma como mucho cada hora (los temporizadores largos no son fiables).
  useEffect(() => {
    if (!gateUntil || gateUntil <= now) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.min(gateUntil - Date.now() + 50, 3_600_000));
    return () => window.clearTimeout(id);
  }, [gateUntil, now]);
  // En la vista previa del editor la pantalla de espera no tapa la web.
  const gateActive = !web.editor && isSiteGateActive(db.settings, now);
  useEffect(() => {
    if (!tk.load.ready) return;
    const identity = web.look.brand.identity;
    const metadata = gateActive ? gateMetadata(identity) : eventMetadata({ starts_at: db.event.date, venue: db.event.venue }, identity, db.event.status === 'en_venta');
    document.title = metadata.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', metadata.description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', metadata.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', metadata.description);
  }, [tk.load.ready, db.event.date, db.event.venue, db.event.status, gateActive, web.look.brand.identity]);
  useEffect(() => {
    if (!tk.load.ready) return;
    // Las preguntas de siempre están en el HTML (index.astro); con algo publicado las arma React (PostSections).
    const custom = web.look.custom;
    document.querySelectorAll<HTMLElement>('[data-public-when-open]').forEach((element) => {
      element.toggleAttribute('hidden', gateActive || (custom && element.hasAttribute('data-web-faq')));
      if (element.hasAttribute('data-web-faq')) element.id = custom ? '' : 'preguntas';
    });
    const on = faqTopics(db);
    document.querySelectorAll('[data-bar-faq]').forEach((element) => element.toggleAttribute('hidden', !on.bar));
    document.querySelectorAll('[data-free-faq]').forEach((element) => element.toggleAttribute('hidden', !on.free));
  }, [gateActive, tk.load.ready, web.look.custom, db]);
  if (!painted) {
    use(waitFirstPaint(web.editor));
    painted = true;
  }
  if (!tk.load.ready) return <EntryLoading error={tk.load.error} identity={web.look.brand.identity} />;
  // Entradas listas y lo publicado todavía en camino (poco común: se pide junto con el catálogo): la misma pantalla,
  // sin volver a pedir el logo (con la base vacía la portada no paga ni un byte más).
  if (!web.settled && !tk.load.error) return <EntryLoading identity={web.look.brand.identity} />;
  if (gateActive) return <Suspense fallback={<EntryLoading identity={web.look.brand.identity} />}><WebGateScreen until={db.settings.siteGateUntil!} /></Suspense>;
  const composition = web.look.ev.composition;
  return composition?.enabled
    ? <Suspense fallback={<EntryLoading identity={web.look.brand.identity} />}><ComposedLanding tk={tk} w={web.look} layout={composition} inspect={web.inspect} /></Suspense>
    : <LandingContent tk={tk} w={web.look} />;
}

function EntryLoading({ error, identity }: { error?: string; identity: SiteIdentity }) {
  // El HTML ya animó esta misma espera: continuarla no debe volver a apagar el logo al hidratar.
  if (!error) return <LoadingState fullPage brand identity={identity} className="loading-state-continuation" label="Cargando la fecha…" detail="Buscando las entradas disponibles." />;
  return (
    <main className="relative flex min-h-[calc(100svh-56px-var(--top-marquee))] items-center justify-center overflow-hidden px-5 py-16">
      <div className="smoke pointer-events-none absolute inset-0 opacity-75" aria-hidden="true" />
      <div className="relative flex max-w-md flex-col items-center text-center" role="status" aria-live="polite">
        {identity.loadingLogo && <picture>{isBrandLogo(identity.loadingLogo) && <BrandLogoSources />}<img src={identity.loadingLogo} alt={identity.name} width="1705" height="922" className="w-full max-w-[320px] object-contain" /></picture>}
        {error ? (
          <>
            <p className="mt-6 text-[17px] text-chrome">No pudimos comprobar si la web está disponible.</p>
            <Pill tone="outline" size="sm" className="mt-5" onClick={() => location.reload()}>Reintentar</Pill>
          </>
        ) : null}
      </div>
    </main>
  );
}

function LandingContent({ tk, w }: { tk: Tk; w: WebLook }) {
  const { lines, load } = tk;
  const nebulaOn = !w.ev.heroVideo;
  useLayoutEffect(() => {
    document.body.classList.toggle('web-has-nebula', nebulaOn);
    return () => document.body.classList.remove('web-has-nebula');
  }, [nebulaOn]);
  const nights = usePublicEvents({ id: tk.db.event.id, date: tk.db.event.date }, load.ready);
  const common = lines.filter((l) => l.t.sector !== 'vip' && !isExtra(l.t));
  const hasExtras = lines.some((l) => isExtra(l.t));
  const vip = lines.filter((l) => l.t.sector === 'vip');
  const presale = load.ready && lines.length === 0;

  const track = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  // Mientras un botón desliza la tira, los capítulos que pasan de largo no cambian la marca.
  const aim = useRef<number | null>(null);
  const go = useCallback((i: number, smooth = true) => {
    const el = track.current;
    if (!el) return;
    const to = Math.max(0, Math.min(el.children.length - 1, i));
    aim.current = to;
    el.scrollTo({ left: to * el.clientWidth, behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
    setCur(to);
  }, []);

  // Capítulos en el orden que publicó el dueño (portada y entradas siempre primero). Ver chapterPlan en webLookFull.
  const hasVip = vip.length > 0 && sectionOn(w.ev, 'vip');
  // Si la fecha no tiene entradas comunes (todo lo que se vende es VIP), el capítulo "Entradas" estaría vacío: no se muestra.
  const onlyVip = load.ready && common.length === 0 && !hasExtras && hasVip;
  const plan = (w.layout ? w.layout.chapters(hasVip) : defaultChapters(hasVip)).filter((c) => !(onlyVip && c.key === 'entradas'));
  const vipAt = plan.findIndex((c) => c.key === 'vip');
  const artists = w.ev.lineup.filter((a) => !a.hidden);
  const faqOn = sectionOn(w.ev, 'preguntas') && faqFor(w.brand.faq, faqTopics(tk.db)).length > 0;
  const node = (c: ChapterStep): ReactNode => {
    switch (c.key) {
      case 'portada': return <Cover tk={tk} w={w} common={common} vip={vip} nights={nights} next={() => go(1)} />;
      case 'entradas': return <Batches tk={tk} w={w} common={common} presale={presale} toVip={vipAt > 0 ? () => go(vipAt) : undefined} vipNote={vipNoteOf(vip, w)} vipGroup={vipForGroups(vip)} />;
      case 'vip': return <Vip tk={tk} w={w} vip={vip} />;
      case 'noche': return <Night tk={tk} w={w} artists={c.withLineup ? artists : null} faqOn={faqOn} />;
      case 'lineup': return <Suspense fallback={<LoadingState label="Cargando el line-up…" />}><LineupChapter artists={artists} /></Suspense>;
      case 'galeria': return <Suspense fallback={<LoadingState label="Cargando las fotos…" />}><GalleryChapter items={w.ev.gallery} /></Suspense>;
    }
  };
  const chapters = plan.map((c) => ({ name: c.name, node: node(c) }));
  // Compu: La noche al pie de la portada y las preguntas (en el HTML), salvo que el dueño publique otro orden.
  const desk = w.layout?.desk ?? { inLanding: true, blocks: [] };

  // Capítulo actual = el que se ve en más del 60 %: sirve para deslizar, tocar y el teclado por igual.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const i = Number((e.target as HTMLElement).dataset.i);
        if (aim.current !== null && i !== aim.current) continue;
        setCur(i);
      }
    }, { root: el, threshold: 0.6 });
    [...el.children].forEach((c) => io.observe(c));
    // Al terminar de deslizar, manda lo que se ve (también si el usuario arrastró con el dedo).
    let t = 0;
    const settle = () => { clearTimeout(t); t = window.setTimeout(() => { aim.current = null; setCur(Math.round(el.scrollLeft / el.clientWidth)); }, 120); };
    el.addEventListener('scroll', settle, { passive: true });
    return () => { io.disconnect(); el.removeEventListener('scroll', settle); clearTimeout(t); };
  }, [chapters.length]);

  // Link de una pública o "ver entradas": se abre directo el capítulo de entradas.
  useEffect(() => {
    if (location.hash === '#entradas') requestAnimationFrame(() => go(1, false));
  }, [go, load.ready]);

  const step = (d: number) => go(cur + d);

  return (
    <>
    {nebulaOn && createPortal(<FlyerAtmosphere />, document.body)}
    <div id="entradas" className="scroll-mt-14">
    <DesktopLanding tk={tk} w={w} common={common} vip={vip} presale={presale} nights={nights} withNight={desk.inLanding} faqOn={faqOn} />
    <section
      aria-roledescription="carrusel"
      aria-label={w.brand.identity.name ? `${w.brand.identity.name}, la fiesta en capítulos` : 'La fiesta en capítulos'}
      className="web-surface relative h-[calc(100svh-56px-var(--top-marquee))] min-h-[620px] bg-bg lg:hidden"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}
    >
      <div className="web-surface relative mx-auto flex h-full w-full flex-col overflow-hidden">
        <div className="flyer-chapters absolute inset-x-0 top-0 z-30 px-5 pt-3">
          <ChapterRail items={chapters.map((c) => c.name)} current={cur} label="Capítulos" onSelect={go} />
        </div>
        <SideArrow dir={-1} hidden={cur === 0} onClick={() => step(-1)} />
        <SideArrow dir={1} hidden={cur === chapters.length - 1} onClick={() => step(1)} />

        <div ref={track} className="story-track relative flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain">
          {chapters.map((c, i) => (
            <article
              key={c.name}
              data-i={i}
              aria-roledescription="capítulo"
              aria-label={`${c.name}, ${i + 1} de ${chapters.length}`}
              aria-hidden={i !== cur || undefined}
              inert={i !== cur || undefined}
              className="relative h-full w-full shrink-0 snap-start snap-always"
              onClick={(e) => {
                // En la vista previa del editor, tocar elige qué editar (editorBridge.ts): no pasa de capítulo.
                if (EDITOR) return;
                // Tocar a la izquierda vuelve; en el resto, avanza. Botones y links hacen lo suyo.
                if ((e.target as Element).closest('a,button,input,select,label,dialog,[role="button"]')) return;
                const r = e.currentTarget.getBoundingClientRect();
                step(e.clientX - r.left < r.width * 0.3 ? -1 : 1);
              }}
            >
              <div className={`relative flex h-full cursor-pointer flex-col px-5 pt-[84px] ${tk.count ? 'pb-[calc(96px+env(safe-area-inset-bottom,0px))]' : 'pb-6'}`}>{c.node}</div>
            </article>
          ))}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">{chapters[cur]?.name}, capítulo {cur + 1} de {chapters.length}</p>
    </section>
    <CartBar tk={tk} />
    </div>
    {desk.blocks.length > 0 && <Suspense fallback={<LoadingState label="Cargando información de la noche…" className="mx-auto max-w-5xl px-5" />}><PostSections blocks={desk.blocks} look={w} faqOn={faqTopics(tk.db)} night={<NightStrip tk={tk} w={w} />} /></Suspense>}
    </>
  );
}


function SideArrow({ dir, hidden, onClick }: { dir: -1 | 1; hidden: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={dir < 0 ? 'Capítulo anterior' : 'Capítulo siguiente'} tabIndex={hidden ? -1 : undefined} aria-hidden={hidden || undefined} className={`web-action absolute top-1/2 z-30 flex size-11 -translate-y-1/2 items-center rounded-full text-ink focus-visible:outline-offset-[-2px] ${dir < 0 ? 'left-0 justify-start' : 'right-0 justify-end'} ${hidden ? 'pointer-events-none opacity-0' : ''}`}><span className={dir < 0 ? 'rail-nudge-l' : 'rail-nudge-r'}><span className={`block ${dir < 0 ? 'rotate-180' : ''}`}><Icon name="chevron" size={22} /></span></span></button>;
}


function ComposedLanding({ tk, w, layout, inspect }: { tk: Tk; w: WebLook; layout: WebLayout; inspect: boolean }) {
  const ev = tk.db.event;
  const nights = usePublicEvents({ id: ev.id, date: ev.date }, tk.load.ready);
  const artists = w.ev.lineup.filter((a) => !a.hidden);
  const faq = faqFor(w.brand.faq, faqTopics(tk.db));
  useLayoutEffect(() => {
    document.body.classList.add('web-has-nebula');
    return () => document.body.classList.remove('web-has-nebula');
  }, []);
  function native(block: LayoutBlock, primary: boolean): ReactNode {
    switch (block.kind) {
      case 'logo': return <CoverLogo hero={w.ev.hero} identity={w.brand.identity} override={block.url} alt={block.alt} />;
      case 'date': {
        const H = primary ? 'h1' : 'h2';
        return <><NightPicker list={nights} className="mb-3 justify-center" /><H className="flyer visual-heading">{flyerDate(ev.date)} · {ev.venue}</H></>;
      }
      case 'tagline': return w.ev.texts.tagline ? <p className="visual-copy">{w.ev.texts.tagline}</p> : null;
      case 'tickets': return <ComposedSales tk={tk} w={w} />;
      case 'countdown': return <>
        {block.text && <p className="mb-2">{block.text}</p>}
        <Countdown to={block.deadline ? `${block.deadline}:00-03:00` : ev.date} done={block.deadline ? 'Terminó la cuenta regresiva' : undefined} />
      </>;
      case 'details': return <NightStrip tk={tk} w={w} compact />;
      case 'map': return planOf(tk) ? <MapButton tk={tk} /> : null;
      case 'lineup': return artists.length ? <Suspense fallback={null}><LineupChapter artists={artists} /></Suspense> : null;
      case 'gallery': return w.ev.gallery.length ? <Suspense fallback={null}><GalleryChapter items={w.ev.gallery} /></Suspense> : null;
      case 'faq': return faq.length ? <Suspense fallback={null}><FaqSection items={faq} embedded /></Suspense> : null;
      case 'instagram': return w.brand.instagram ? <a className="visual-link" href={`https://www.instagram.com/${w.brand.instagram}/`}>@{w.brand.instagram}</a> : null;
      case 'contact': return w.brand.contactEmail ? <a className="visual-link" href={`mailto:${w.brand.contactEmail}`}>{w.brand.contactEmail}</a> : null;
      case 'age': return w.brand.ageNote ? <p>{w.brand.ageNote}</p> : null;
      default: return null;
    }
  }
  return <>{createPortal(<FlyerAtmosphere />, document.body)}<VisualPage layout={layout} inspect={inspect} renderNative={native} /><CartBar tk={tk} /></>;
}

function ComposedSales({ tk, w }: { tk: Tk; w: WebLook }) {
  const [category, setCategory] = useState<'general' | 'vip'>('general');
  const common = tk.lines.filter((l) => l.t.sector !== 'vip' && !isExtra(l.t));
  const general = common.length > 0 || tk.lines.some((l) => isExtra(l.t));
  const vip = tk.lines.filter((l) => l.t.sector === 'vip');
  const showVip = !!vip.length && (!general || category === 'vip');
  return <div className="visual-sales web-card web-card-xl web-card-glass flex flex-col p-4 sm:p-6">
    {general && vip.length > 0 && <div role="group" aria-label="Tipo de entrada" className="mb-5 grid grid-cols-2 gap-2 rounded-full border border-line p-1">
      <Pill size="head" tone={!showVip ? 'chrome' : 'quiet'} aria-pressed={!showVip} onClick={() => setCategory('general')}>General</Pill>
      <Pill size="head" tone={showVip ? 'chrome' : 'quiet'} aria-pressed={showVip} onClick={() => setCategory('vip')}>{vipTab(vip, w)}</Pill>
    </div>}
    {showVip ? <Vip tk={tk} w={w} vip={vip} /> : <Batches tk={tk} w={w} common={common} presale={!tk.lines.length} />}
  </div>;
}











const vipNoteOf = (vip: Line[], w: WebLook) => {
  const v = vipSummary(vip);
  // Sin texto propio del dueño, la bajada sale de lo que hay cargado: no promete mesas ni consumo que no existen.
  if (!v.allSold) return w.ev.texts.vipSubtitle === BASE_TEXTS.vipSubtitle ? vipOffer(vip) : undefined;
  return v.othersOpen ? w.ev.texts.vipTablesSoldOut : 'VIP sold out';
};












export default withBoundary(StoryLanding, 'web:portada');
