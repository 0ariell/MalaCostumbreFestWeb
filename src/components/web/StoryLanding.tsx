import { BrandLogoSources, brandLogoSizes, isBrandLogo } from '@/components/ui/BrandLogo';
import { Suspense, lazy, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { available, batchRules, batchState, soldPrice, unitCredit, unitFee, unitPrice } from '@/lib/domain/batches';
import type { Batch } from '@/lib/domain/types';
import type { WebHero } from '@/lib/domain/webContent';
import type { SiteIdentity } from '@/config/siteIdentity';
import type { LayoutBlock, WebLayout } from '@/lib/domain/webLayout';
import { money } from '@/lib/domain/money';
import { Icon } from '@/components/ui/Icon';
import { LoadingState } from '@/components/ui/LoadingState';
import { withBoundary } from '@/lib/monitoring';
import { useTickets, type Line } from './useTickets';
import { remoteStore } from '@/lib/data/supabase/store';
import { ChapterRail, Flyer, Pill, PillLink, Plate, ScrollPane } from './ui';
import { CartBar } from './CartBar';
import { TicketCardIcon, ticketCardIcon } from '@/components/ui/TicketCardIcon';
import { tableKey, type MapTable } from './venueKeys';
import { isSiteGateActive, siteGateDeadline } from '@/lib/domain/siteGate';
import { eventMetadata, gateMetadata } from '@/lib/domain/gatePreview';
import { activeEventId } from '@/config/supabase';
import { BASE_AGE, BASE_TEXTS, baseLook, cachedPublished, defaultChapters, fetchPublished, isEditorPreview, isEmptyPub, loadFull, prefetchedNow, sectionOn, type ChapterStep, type Published, type WebLook } from './webLook';
import { longDate } from '@/lib/data/supabase/events';
import { NightPicker, flyerDate, usePublicEvents } from './NightPicker';
import type { PublicEvent } from '@/lib/data/supabase/publicEvents';

// F4.4 parte 2: el mapa de mesas y la pantalla de espera se bajan solo cuando se usan (no en cada visita a la portada).
const loadMap = () => import('./VenueMap');
const loadTables = () => import('./ViniciusTables');
const VenueMap = lazy(() => loadMap().then((m) => ({ default: m.VenueMap })));
const ViniciusMap = lazy(() => loadMap().then((m) => ({ default: m.ViniciusMap })));
const ViniciusTables = lazy(() => loadTables().then((m) => ({ default: m.ViniciusTables })));
const WebGateScreen = lazy(() => import('./WebGateScreen'));

// Solo con contenido de "Editar la web": se bajan cuando se usan (la portada de siempre no las paga).
const extras = () => import('./WebExtras');
const GalleryChapter = lazy(() => extras().then((m) => ({ default: m.GalleryChapter })));
const LineupChapter = lazy(() => extras().then((m) => ({ default: m.LineupChapter })));
const RichLineup = lazy(() => extras().then((m) => ({ default: m.RichLineup })));
const PostSections = lazy(() => extras().then((m) => ({ default: m.PostSections })));
const HeroMedia = lazy(() => extras().then((m) => ({ default: m.HeroMedia })));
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
    return { look: baseLook(eventId), settled: !editor && !!early && isEmptyPub(early.d) && isEmptyPub(cachedPublished(eventId)), inspect: editor };
  });
  useEffect(() => {
    let live = true;
    let seq = 0;
    let custom = false;
    const done = () => { if (live) setState((s) => (s.settled ? s : { ...s, settled: true })); };
    // Nada publicado: la web de siempre, sin bajar nada. Algo publicado: se sanea y se aplica (webLookFull).
    const show = (pub: Published | null, inspect = editor) => {
      const n = ++seq;
      if (isEmptyPub(pub) && !custom) { setState((s) => (s.settled && !s.look.custom ? { ...s, inspect } : { look: baseLook(eventId), settled: true, inspect })); return; }
      custom = !isEmptyPub(pub);
      void loadFull().then((m) => {
        if (!live || n !== seq) return;
        const look = m.lookFrom(pub, eventId);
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
    // Solo en la portada real, una vez por visita; los errores y la vista previa no esperan.
    if (editor || remoteStore.status().error) return;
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
  }, [gateActive, tk.load.ready, web.look.custom]);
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
  const common = lines.filter((l) => l.t.sector !== 'vip');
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
  const onlyVip = load.ready && common.length === 0 && hasVip;
  const plan = (w.layout ? w.layout.chapters(hasVip) : defaultChapters(hasVip)).filter((c) => !(onlyVip && c.key === 'entradas'));
  const vipAt = plan.findIndex((c) => c.key === 'vip');
  const artists = w.ev.lineup.filter((a) => !a.hidden);
  const faqOn = sectionOn(w.ev, 'preguntas') && w.brand.faq.some((f) => !f.hidden);
  const node = (c: ChapterStep): ReactNode => {
    switch (c.key) {
      case 'portada': return <Cover tk={tk} w={w} common={common} vip={vip} nights={nights} next={() => go(1)} />;
      case 'entradas': return <Batches tk={tk} w={w} common={common} presale={presale} toVip={vipAt > 0 ? () => go(vipAt) : undefined} vipNote={vipNoteOf(vip, w)} />;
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
    {desk.blocks.length > 0 && <Suspense fallback={<LoadingState label="Cargando información de la noche…" className="mx-auto max-w-5xl px-5" />}><PostSections blocks={desk.blocks} look={w} night={<NightStrip tk={tk} w={w} />} /></Suspense>}
    </>
  );
}


function SideArrow({ dir, hidden, onClick }: { dir: -1 | 1; hidden: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={dir < 0 ? 'Capítulo anterior' : 'Capítulo siguiente'} tabIndex={hidden ? -1 : undefined} aria-hidden={hidden || undefined} className={`web-action absolute top-1/2 z-30 flex size-11 -translate-y-1/2 items-center rounded-full text-ink focus-visible:outline-offset-[-2px] ${dir < 0 ? 'left-0 justify-start' : 'right-0 justify-end'} ${hidden ? 'pointer-events-none opacity-0' : ''}`}><span className={dir < 0 ? 'rail-nudge-l' : 'rail-nudge-r'}><span className={`block ${dir < 0 ? 'rotate-180' : ''}`}><Icon name="chevron" size={22} /></span></span></button>;
}

type Tk = ReturnType<typeof useTickets>;

function ComposedLanding({ tk, w, layout, inspect }: { tk: Tk; w: WebLook; layout: WebLayout; inspect: boolean }) {
  const ev = tk.db.event;
  const nights = usePublicEvents({ id: ev.id, date: ev.date }, tk.load.ready);
  const artists = w.ev.lineup.filter((a) => !a.hidden);
  const faq = w.brand.faq.filter((f) => !f.hidden);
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
      case 'map': return tk.db.settings.venuePlan ? <MapButton tk={tk} /> : null;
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
  const common = tk.lines.filter((l) => l.t.sector !== 'vip');
  const vip = tk.lines.filter((l) => l.t.sector === 'vip');
  const showVip = !!vip.length && (!common.length || category === 'vip');
  return <div className="visual-sales web-card web-card-xl web-card-glass flex flex-col p-4 sm:p-6">
    {common.length > 0 && vip.length > 0 && <div role="group" aria-label="Tipo de entrada" className="mb-5 grid grid-cols-2 gap-2 rounded-full border border-line p-1">
      <Pill size="head" tone={!showVip ? 'chrome' : 'quiet'} aria-pressed={!showVip} onClick={() => setCategory('general')}>General</Pill>
      <Pill size="head" tone={showVip ? 'chrome' : 'quiet'} aria-pressed={showVip} onClick={() => setCategory('vip')}>{w.ev.texts.vipTitle || 'VIP'}</Pill>
    </div>}
    {showVip ? <Vip tk={tk} w={w} vip={vip} /> : <Batches tk={tk} w={w} common={common} presale={!tk.lines.length} />}
  </div>;
}

/** Nebulosas de luz en CSS, sin texturas ampliadas, detrás de todos los capítulos. */
function FlyerAtmosphere() {
  return (
    <div className="flyer-atmosphere" aria-hidden="true">
      <svg className="flyer-stars" viewBox="0 0 600 900" fill="currentColor">
        <path d="M18 240q0 8-8 9 8 1 8 9 1-8 9-9-8-1-9-9ZM580 710q0 12-12 14 12 1 12 14 2-13 14-14-12-2-14-14ZM580 360q0 5-5 6 5 1 5 6 1-5 6-6-5-1-6-6Z" />
      </svg>
    </div>
  );
}

function DesktopLanding({ tk, w, common, vip, presale, nights, withNight, faqOn }: { tk: Tk; w: WebLook; common: Line[]; vip: Line[]; presale: boolean; nights: PublicEvent[]; withNight: boolean; faqOn: boolean }) {
  const ev = tk.db.event;
  const [category, setCategory] = useState<'general' | 'vip'>('general');
  const vipOn = vip.length > 0 && sectionOn(w.ev, 'vip');
  // Sin entradas comunes (todo es VIP): se muestra solo el VIP, sin el selector General / VIP.
  const onlyVip = tk.load.ready && common.length === 0 && vipOn;
  const tagline = w.ev.texts.tagline;
  const age = w.brand.ageNote;
  return (
    <section aria-label={w.brand.identity.name ? `Fecha y entradas de ${w.brand.identity.name}` : 'Fecha y entradas'} data-original-landing className="relative hidden overflow-hidden lg:block">
      {w.ev.heroVideo && <Suspense fallback={null}><HeroMedia video={w.ev.heroVideo} poster={coverOf(tk)} buttonClass="right-6 top-6" /></Suspense>}
      <div className="relative mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1.15fr)_minmax(400px,.85fr)] items-start gap-12 px-10 py-10 xl:gap-20 xl:px-16">
        <div className="flex min-w-0 flex-col pt-6">
          <NightPicker list={nights} className="mb-6" />
          <CoverLogo hero={w.ev.hero} identity={w.brand.identity} />
          <h1 className="flyer mt-2 text-[clamp(64px,6.4vw,100px)]">{longDate(ev.date).split(' ')[0]} {flyerDate(ev.date).split(' ')[1]}<span className="mt-2 block text-chrome">{ev.venue}.</span></h1>
          {tagline && <p data-reveal="" className="mt-5 max-w-[26ch] text-[22px] leading-snug">{tagline === BASE_TEXTS.tagline ? <>La noche se nos hizo<br />mala costumbre…</> : tagline}</p>}
          {(!w.ev.hero?.hideCountdown || age) && <div data-reveal="" className="mt-6 flex items-center gap-6">{!w.ev.hero?.hideCountdown && <Countdown to={ev.date} />}{age && <span className="max-w-[15ch] text-sm text-muted">{age === BASE_AGE ? <>Mayores de 18.<br />QR y DNI físico.</> : age}</span>}</div>}
          {faqOn && <PillLink href="#preguntas" size="head" tone="outline" className="mt-6 self-start">Preguntas frecuentes</PillLink>}
        </div>
        <div className="flex h-[clamp(590px,calc(100vh-160px),800px)] min-h-0 flex-col overflow-hidden web-card web-card-xl web-card-glass p-6 xl:p-8">
          {vipOn && !onlyVip && <div role="group" aria-label="Tipo de entrada" className="mb-6 grid grid-cols-2 gap-2 rounded-full border border-line p-1">
            {(['general', 'vip'] as const).map((c) => <Pill key={c} size="head" tone={category === c ? 'chrome' : 'quiet'} aria-pressed={category === c} onClick={() => setCategory(c)}>{c === 'general' ? 'General' : w.ev.texts.vipTitle || 'Mesas y VIP'}</Pill>)}
          </div>}
          {(onlyVip || category === 'vip') && vipOn ? <Vip tk={tk} w={w} vip={vip} /> : <Batches tk={tk} w={w} common={common} presale={presale} />}
        </div>
      </div>
      {withNight && <NightStrip tk={tk} w={w} />}
    </section>
  );
}

/** "La noche" en la compu: fecha, lugar e ingreso al pie de la portada. */
function NightStrip({ tk, w, compact = false }: { tk: Tk; w: WebLook; compact?: boolean }) {
  const ev = tk.db.event;
  return (
    <div className={compact ? 'grid gap-3 border-t border-line py-4 text-sm' : 'relative mx-auto grid max-w-[1400px] grid-cols-3 gap-10 border-t border-line px-16 py-8 text-sm'}>
      <p className="text-muted">Fecha<span className="mt-1 block font-semibold text-white">{dateLong(ev.date)}{customDoors(w) ? `, ${doorsPhrase(customDoors(w))}` : ''}</span></p>
      <p className="text-muted">Lugar<span className="mt-1 block font-semibold text-white">{ev.venue}{placeOf(ev.address, ' · ')}</span></p>
      {w.brand.ageNote && <p className="text-muted">Ingreso<span className="mt-1 block font-semibold text-white">{w.brand.ageNote}</span></p>}
    </div>
  );
}

/** La portada de la fecha (Panel → Datos del evento), para el video de portada mientras carga (HeroMedia la sanea). */
const coverOf = (tk: Tk) => tk.db.settings.cover;

function CoverLogo({ hero, identity, mobile = false, override, alt }: { hero?: WebHero; identity: SiteIdentity; mobile?: boolean; override?: string; alt?: string }) {
  const size = hero?.logoSize ?? 'normal';
  const phone = { compact: 240, normal: 320, large: 375 }[size], desktop = { compact: 410, normal: 540, large: 650 }[size];
  const width = mobile ? phone : desktop;
  const logo = override || hero?.logo || identity.coverLogo;
  if (!logo) return null;
  const original = isBrandLogo(logo);
  return <picture data-hero-logo="" data-reveal="" data-reveal-kind="logo" className={mobile ? 'mt-7 block w-full shrink-0 px-2' : undefined}>
    {original && <BrandLogoSources sizes={brandLogoSizes(phone, desktop)} />}
    <img src={logo} alt={alt ?? identity.name} width="1705" height="922" style={{ maxWidth: width }}
      className={`${mobile ? 'mx-auto ' : ''}w-full ${!original ? 'aspect-[1705/922] object-contain' : ''}`} fetchPriority="high" />
  </picture>;
}

/** Lo que más apura, con datos reales: la tanda activa con pocos lugares o las tandas que ya se fueron. */
function urgency(common: Line[], w: WebLook): string | null {
  const gone = common.flatMap((l) => l.all).filter((b) => available(b) <= 0).length;
  return gone ? (gone === 1 ? w.ev.texts.firstBatchGone || null : `Ya se fueron ${gone} tandas`) : null;
}

function Cover({ tk, w, common, vip, nights, next }: { tk: Tk; w: WebLook; common: Line[]; vip: Line[]; nights: PublicEvent[]; next: () => void }) {
  const ev = tk.db.event;
  const active = [...common, ...vip].map((l) => l.b).filter((b): b is Batch => !!b);
  const from = active.filter((b) => !b.free).map((b) => unitPrice(b) + unitFee(b)).sort((a, b) => a - b)[0];
  const freeOpen = active.some((b) => b.free);
  const alert = tk.load.ready ? urgency(common, w) : null;
  // La entrada más barata y lo que trae para la barra (el gancho de la portada).
  const cheapest = [...common, ...vip].filter((l) => l.b && !l.b.free).sort((x, y) => unitPrice(x.b!) + unitFee(x.b!) - (unitPrice(y.b!) + unitFee(y.b!)))[0];
  const credit = cheapest ? unitCredit(cheapest.t, cheapest.b ?? undefined) : null;
  const cta = tk.load.ready && !tk.lines.length ? 'Cuándo abre la venta' : freeOpen ? 'Sacar mi QR GRATIS' : from ? `Sacá tu entrada a partir de ${money(from)}` : 'Ver entradas';
  const buy = (
    <Pill onClick={next} className="relative w-full">
      {cta}
      <Icon name="chevron" size={18} />
    </Pill>
  );
  const buyFirst = w.ev.hero?.mobileOrder === 'action-first';
  const purchase = (
    <div data-reveal-list="" className={`${buyFirst ? 'mt-1' : 'mt-auto'} flex w-full shrink-0 flex-col items-center gap-3 pt-4`}>
      {from && !freeOpen ? (
        <Plate className="flex w-full items-center justify-between gap-3 py-3 pr-3 pl-5">
          <span className="min-w-0">
            <span className="flyer block text-[clamp(34px,10vw,44px)] leading-none">{money(from)}</span>
            <span className="mt-1 block text-[14px] leading-tight font-semibold">{credit ? `Incluye ${money(credit)} para la barra` : 'Entrada general'}</span>
          </span>
          <Pill tone="dark" size="md" onClick={next} className="shrink-0">Comprar<Icon name="chevron" size={16} /></Pill>
        </Plate>
      ) : buy}
      {alert && <p className="flyer text-center text-[20px] text-chrome">{alert}</p>}
    </div>
  );
  return (
    <>
      {w.ev.heroVideo && <Suspense fallback={null}><HeroMedia video={w.ev.heroVideo} poster={coverOf(tk)} /></Suspense>}
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto pt-1 pb-5">
        <NightPicker list={nights} className="mb-3 w-full justify-center" />
        {/* Con la compra arriba (fechas con anuncios, decisión 015) sin el aire de arriba: fecha, precio y "Comprar" entran en la vista previa de Instagram (360 px). */}
        <h1 className={`flyer ${buyFirst ? 'mt-2' : 'mt-[clamp(0px,calc(100svh-780px),54px)]'} grid min-h-14 shrink-0 place-items-center text-center text-[clamp(38px,11.5vw,52px)] leading-none text-white`}>{flyerDate(ev.date)} · {ev.venue}</h1>
        {buyFirst && purchase}
        <CoverLogo hero={w.ev.hero} identity={w.brand.identity} mobile />
        {!buyFirst && purchase}
        {(!w.ev.hero?.hideCountdown || w.ev.texts.tagline) && <div data-reveal-list="" className="mt-auto flex shrink-0 flex-col items-center gap-3 pt-5">
          {w.ev.texts.tagline && <p className="text-center text-[15px] text-chrome">{w.ev.texts.tagline}</p>}
          {!w.ev.hero?.hideCountdown && <Countdown to={ev.date} />}
        </div>}
      </div>
    </>
  );
}

/** Cuenta regresiva en una placa: días, horas, minutos. */
function Countdown({ to, done = 'La noche ya empezó' }: { to: string; done?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const ms = Math.max(0, new Date(to).getTime() - now);
  const parts: [number, string][] = [[Math.floor(ms / 864e5), 'días'], [Math.floor(ms / 36e5) % 24, 'horas'], [Math.floor(ms / 6e4) % 60, 'min']];
  if (!ms) return <Plate className="flyer px-6 py-3 text-[34px]">{done}</Plate>;
  return (
    <Plate className="flex items-start gap-4 px-6 pt-3 pb-3" >
      <span role="timer" className="sr-only">Faltan {parts[0][0]} días, {parts[1][0]} horas y {parts[2][0]} minutos</span>
      {parts.map(([n, l], i) => (
        <span key={l} aria-hidden className={`flex flex-col items-center ${i ? 'border-l border-black/10 pl-4' : ''}`}>
          <span className="num text-[36px] leading-none font-extrabold [font-stretch:110%]">{String(n).padStart(2, '0')}</span>
          <span className="muted mt-0.5 text-[12px] font-medium">{l}</span>
        </span>
      ))}
    </Plate>
  );
}

function Batches({ tk, w, common, presale, toVip, vipNote }: { tk: Tk; w: WebLook; common: Line[]; presale: boolean; toVip?: () => void; vipNote?: string }) {
  if (!tk.load.ready) return <Loading error={tk.load.error} />;
  if (presale) {
    return (
      <>
        <Flyer as="h2" className="text-white">La venta<br />abre pronto</Flyer>
        {tk.opensAt && <p className="flyer mt-4 text-[24px] text-chrome">Abre el {tk.opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>}
        <p className="mt-4 max-w-[32ch] text-[17px] text-white/80">Creá tu cuenta para comprar cuando abra la venta.</p>
        <PillLink href="/registro?next=/%23entradas" className="mt-auto w-full">Crear mi cuenta</PillLink>
      </>
    );
  }
  return (
    <>
      <Flyer as="h2" className="text-white">Entradas</Flyer>
      {tk.closed && <p className="mt-3 text-[16px] font-semibold text-chrome">La venta está cerrada por ahora.</p>}
      {tk.promoterName && <p className="mt-2 text-[15px] text-white/80">Te atiende <b className="text-white">{tk.promoterName}</b>.</p>}
      <ScrollPane label="Entradas comunes" className="flex flex-col gap-6 pt-5 pb-16">
        {common.map((l) => (
          <ol key={l.t.id} aria-label={l.t.name} data-reveal-list="" className="flex flex-col">
            {l.all.map((b) => {
              const st = batchState(tk.db, b);
              const rules = batchRules(l.t, b, money);
              if (st === 'activa') return (
                <Plate as="li" key={b.id} className="my-2 px-4 pt-4 pb-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="flyer text-[28px]">{b.name}</p>
                    <p className="num shrink-0 text-[26px] leading-none font-extrabold [font-stretch:108%]">{b.free ? 'Gratis' : money(unitPrice(b) + unitFee(b))}</p>
                  </div>
                  {b.description?.trim() && <p className="muted mt-1.5 text-[15px]">{b.description.trim()}</p>}
                  {rules && <p className="muted mt-2 text-[14px]">{rules}</p>}
                  {unitCredit(l.t, b) > 0 && <p className="muted mt-1 text-[13px]">El saldo vale solo esa noche.</p>}
                  {tk.db.settings.showRemaining && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/[.06] px-2.5 py-1 text-[13px] font-bold"><span aria-hidden className="size-1.5 rounded-full bg-current" />{available(b) === 1 ? `Queda 1 ${b.free ? 'QR disponible' : 'disponible'}` : `Quedan ${available(b)} ${b.free ? 'QR disponibles' : 'disponibles'}`}</p>}
                  {unitFee(b) > 0 && <p className="muted mt-1 text-[13px]">Incluye {money(unitFee(b))} de cargo de servicio.</p>}
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <span />
                    {!tk.closed && <Stepper l={l} max={tk.maxFor(l)} change={tk.change} />}
                  </div>
                </Plate>
              );
              return (
                <li key={b.id} className={`web-card my-2 px-4 py-3 ${st === 'agotada' || st === 'cerrada' ? 'web-card-off' : ''}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span>
                      <span className={`flyer block text-[22px] ${st === 'agotada' || st === 'cerrada' ? 'text-white/60 line-through decoration-2' : 'text-white'}`}>{b.name}</span>
                    </span>
                    <span className="num shrink-0 text-[20px] font-extrabold text-white">{st === 'agotada' ? 'Agotada' : st === 'cerrada' ? 'Cerrada' : b.free ? 'Gratis' : money(unitPrice(b) + unitFee(b))}</span>
                  </div>
                  {b.description?.trim() && <p className="mt-1 text-[13px] text-white/60">{b.description.trim()}</p>}
                  {st === 'proxima' && <p className="mt-1 text-[13px] text-white/80">{b.opensAt ? `Abre el ${new Date(b.opensAt).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Próxima tanda'}</p>}
                </li>
              );
            })}
            {!l.b && <li className="py-2 text-[15px] font-semibold text-white/70">{l.t.name}: {l.all.some((b) => batchState(tk.db, b) === 'proxima') ? 'próximamente' : l.all.length > 0 && l.all.every((b) => available(b) <= 0) ? 'agotado' : 'sin tandas abiertas'}</li>}
          </ol>
        ))}
      </ScrollPane>
      {toVip && (
        <button type="button" onClick={toVip} data-reveal="" className="mt-3 flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 web-card web-card-link px-4 py-3 text-left text-white">
          <span><span className="flyer block text-[22px]">¿Vienen en grupo?</span><span className="text-[15px] text-white/70">{vipNote ?? w.ev.texts.vipSubtitle}</span></span>
          <span className="grid size-10 shrink-0 place-items-center rounded-full ring-1 ring-white/40"><Icon name="chevron" size={18} /></span>
        </button>
      )}
    </>
  );
}

/** Vendida: se agotó en la web o el dueño la marcó como vendida por fuera. */
// Una mesa cuya tanda ya cerró (regalada y todavía sin canjear) también figura vendida: nadie más la puede comprar.
const isSoldOut = (l: Line) => !!l.t.soldOutside || (!l.b && l.all.length > 0 && l.all.every((b) => available(b) <= 0 || (l.t.kind === 'mesa' && !!b.closesAt && new Date(b.closesAt) <= new Date())));

const vipNoteOf = (vip: Line[], w: WebLook) => {
  const v = vipSummary(vip);
  return !v.allSold ? undefined : v.othersOpen ? w.ev.texts.vipTablesSoldOut : 'VIP sold out';
};

/** Estado de cada mesa para el mapa: elegida, libre, vendida o cerrada (sin tanda abierta). */
function mapTables(lines: Line[]): Record<string, MapTable & { id: string }> {
  const out: Record<string, MapTable & { id: string }> = {};
  for (const l of lines) {
    if (l.t.kind !== 'mesa') continue;
    const state = isSoldOut(l) ? 'vendida' : !l.b ? 'cerrada' : l.q > 0 ? 'elegida' : 'libre';
    const was = soldPrice(l.all);
    const label = state === 'vendida' ? `vendida${was ? ` a ${money(was)}` : ''}` : state === 'cerrada' ? 'no disponible' : `${l.t.peoplePerUnit} personas, ${money(unitPrice(l.b!) + unitFee(l.b!))}${state === 'elegida' ? ', elegida' : ''}`;
    out[tableKey(l.t.name)] = { id: l.t.id, state, label };
  }
  return out;
}

/** Resumen del VIP para el botón de Entradas y la cabecera: cuántas mesas quedan y si queda algo para vender. */
function vipSummary(vip: Line[]) {
  const mesas = vip.filter((l) => l.t.kind === 'mesa');
  const left = mesas.filter((l) => !isSoldOut(l)).length;
  const othersOpen = vip.some((l) => l.t.kind !== 'mesa' && l.b);
  return { mesas, left, allSold: mesas.length > 0 && left === 0, othersOpen };
}

function Vip({ tk, w, vip }: { tk: Tk; w: WebLook; vip: Line[] }) {
  const t = w.ev.texts;
  const tables = mapTables(vip);
  const { mesas, left, allSold, othersOpen } = vipSummary(vip);
  // Ordenado: primero lo que se puede comprar; lo vendido queda abajo, junto y compacto.
  const open = vip.filter((l) => !isSoldOut(l));
  const gone = vip.filter((l) => isSoldOut(l));
  const pick = (key: string) => {
    const l = vip.find((x) => x.t.id === tables[key]?.id);
    if (l && !tk.closed) tk.change(l.t.id, l.q > 0 ? -l.q : 1);
  };
  return (
    <>
      <div className="vip-heading">
        <Flyer as="h2" size="xl" className="text-white">{t.vipTitle && t.vipTitle !== BASE_TEXTS.vipTitle ? t.vipTitle : 'VIP'}</Flyer>
        <svg aria-hidden="true" className="vip-spark" viewBox="0 0 64 64" fill="currentColor"><path d="M32 0c0 23-9 32-32 32 23 0 32 9 32 32 0-23 9-32 32-32C41 32 32 23 32 0Z" /></svg>
      </div>
      {!allSold && <p className="mt-2 text-[16px] text-white/75">{mesas.length ? <><b className="text-white">{left === 1 ? 'Queda 1 mesa' : `Quedan ${left} de ${mesas.length} mesas`}</b>.</> : 'Acceso al VIP y consumo incluido. Un QR para todo el grupo.'}</p>}
      <ScrollPane label="Opciones VIP" className="pt-4 pb-16">
      {allSold && (
        <div role="status" className="mr-6 mb-2 rounded-[18px] border border-chrome/25 bg-bg px-5 pt-7 pb-6 text-center">
          <p className="flyer neon-sign text-[clamp(72px,22vw,104px)] leading-[.85]">Sold<br />out</p>
          <p className="mt-5 text-[17px] font-semibold text-white">{othersOpen ? t.vipAllSoldOutTitle : 'Se vendió todo el VIP.'}</p>
          <p className="mt-1 text-[15px] text-white/70">{othersOpen ? t.vipOnlyVouchersLeft : t.vipAllSoldOutBody}</p>
        </div>
      )}
      {open.length > 0 && (
      <ul data-reveal-list="" className="flex flex-col gap-4 px-1 pt-3 pr-6">
        {open.map((l) => {
          const credit = unitCredit(l.t, l.b);
          const off = !l.b;
          const chosen = l.q > 0;
          const icon = ticketCardIcon(l.t.cardIcon);
          return (
            <li key={l.t.id} className={`vip-ticket relative flex min-h-[112px] flex-wrap items-end justify-between gap-x-3 gap-y-2 rounded-[18px] border px-4 py-4 ${off ? 'is-off opacity-65' : chosen ? 'is-chosen text-black' : ''}`}>
              <TicketCardIcon name={l.t.cardIcon} className="absolute -right-4 -top-2 z-10" />
              <span className={`min-w-0 flex-[1_1_150px] ${icon ? 'pr-8' : ''}`}>
                <span className={`flyer block text-[28px] leading-none ${off ? 'text-white/50' : chosen ? '' : 'text-white'}`}>{l.t.name}</span>
                <span className={`flyer num mt-2 block text-[32px] ${off ? 'text-white/50' : chosen ? 'text-black' : 'text-white'}`}>{off ? (l.t.kind === 'mesa' ? 'Vendida' : 'Agotada') : money(unitPrice(l.b!) + unitFee(l.b!))}</span>
                {l.b && unitFee(l.b) > 0 && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>Incluye {money(unitFee(l.b))} de cargo de servicio.</span>}
                <span className={`mt-2 block text-[14px] leading-snug ${chosen ? 'text-black/70' : 'text-white/75'}`}>{l.t.peoplePerUnit === 1 ? '1 persona' : `${l.t.peoplePerUnit} personas`}{credit ? `, ${money(credit)} de consumo` : ''}</span>
                {l.t.kind === 'mesa' && l.b && l.b.quota > 1 && tk.db.settings.showRemaining && <span className={`mt-0.5 block text-[13px] font-bold ${chosen ? 'text-black/70' : 'text-white/80'}`}>{available(l.b) === 1 ? 'Queda 1 mesa' : `Quedan ${available(l.b)} mesas`}</span>}
                {[l.t.detail, l.b?.description].map((x) => x?.trim()).filter(Boolean).map((x) => <span key={x} className={`mt-0.5 block text-[13px] leading-snug ${chosen ? 'text-black/70' : 'text-white/65'}`}>{x}</span>)}
                {credit > 0 && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>El saldo vale solo esa noche.</span>}
                {l.b?.entryUntil && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>Entrás hasta las {l.b.entryUntil}.</span>}
              </span>
                <span className="ml-auto flex shrink-0 flex-col items-end">
                {!off && !tk.closed && (l.t.kind === 'mesa' && !tk.owner && tk.maxFor(l) <= 1
                  ? <Pill size="sm" tone={chosen ? 'dark' : 'solid'} onClick={() => tk.change(l.t.id, chosen ? -1 : 1)} aria-pressed={chosen} aria-label={`${chosen ? 'Quitar' : 'Reservar'} ${l.t.name}`}>{chosen ? 'Elegida' : 'Reservar'}</Pill>
                  : <Stepper l={l} max={tk.maxFor(l)} change={tk.change} light={!chosen} />)}
              </span>
            </li>
          );
        })}
      </ul>
      )}
      {gone.length > 0 && (
        <section aria-label={allSold ? 'Mesas vendidas' : 'Vendidas'} className="pt-6 pr-6">
          <p className="flyer mb-3 px-1 text-[20px] text-white/60">{allSold && !othersOpen ? 'Todo vendido' : gone.length === 1 ? 'Ya se vendió' : `Ya se vendieron ${gone.length}`}</p>
          <ul data-reveal-list="" className="grid grid-cols-2 gap-3">
            {gone.map((l) => (
              <li key={l.t.id} className="sold-card flex min-h-[92px] flex-col justify-between rounded-[16px] border border-white/10 px-4 py-3">
                <span className="flyer block text-[20px] leading-none text-white/55">{l.t.name}</span>
                <span className="mt-3 flex flex-wrap items-end justify-between gap-2">
                  <span className="flex flex-col text-[13px] leading-tight text-white/45">
                    {soldPrice(l.all) !== undefined && <span className="num text-[15px] font-bold text-white/70">{money(soldPrice(l.all)!)}</span>}
                    <span>{l.t.peoplePerUnit} pers.</span>
                  </span>
                  <span className="flyer rounded-full border border-chrome/45 px-2.5 pt-1 pb-[3px] text-[14px] text-chrome">{l.t.kind === 'mesa' ? 'Vendida' : 'Agotada'}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {mesas.length > 0 && tk.db.settings.venuePlan?.layout === 'legacy_sucht' && <MapDisclosure tables={tables} onPick={tk.closed ? undefined : pick} />}
      {mesas.length > 0 && tk.db.settings.venuePlan?.layout === 'legacy_vinicius' && <Suspense fallback={null}><ViniciusTables tables={tables} onPick={tk.closed ? undefined : pick} /></Suspense>}
      {tk.db.settings.venuePlan?.layout === 'image' && <MapButton tk={tk} />}
      </ScrollPane>
    </>
  );
}

function Stepper({ l, max, change, light = false }: { l: Line; max: number; change: (id: string, d: number) => void; light?: boolean }) {
  const tone = light ? 'bg-white text-black' : 'bg-black text-white';
  return l.q === 0 ? (
    <Pill tone={light ? 'solid' : 'dark'} size="sm" className="web-stepper" disabled={max < 1} onClick={() => change(l.t.id, 1)} aria-label={`Agregar ${l.t.name}`}>Agregar</Pill>
  ) : (
    <span className={`web-stepper flex h-11 items-center rounded-[var(--web-btn-radius,9999px)] ${tone}`}>
      <button type="button" className="web-action web-step grid size-11 place-items-center rounded-[inherit] text-xl font-bold focus-visible:outline-offset-[-3px]" onClick={() => change(l.t.id, -1)} aria-label={`Quitar ${l.t.name}`}>−</button>
      <span className="num w-6 text-center text-[18px] font-bold" aria-live="polite">{l.q}</span>
      <button type="button" className="web-action web-step grid size-11 place-items-center rounded-[inherit] text-xl font-bold focus-visible:outline-offset-[-3px] disabled:opacity-30" disabled={l.q >= max} onClick={() => change(l.t.id, 1)} aria-label={`Agregar otra ${l.t.name}`}>+</button>
    </span>
  );
}

/** "Viernes 27 de noviembre" (sin la hora: la apertura va aparte). */
const dateLong = (iso: string) => longDate(iso);

/** La dirección sale de Datos del evento (panel); si todavía no está, se muestra solo el lugar. */
const placeOf = (address: string | undefined, sep: string) => !address?.trim() || /confirmar/i.test(address) ? '' : `${sep}${address.trim().replace(/\.$/, '')}`;

/** Horario de puertas cargado en "Editar la web" (vacío si quedó el de siempre, "Horario a confirmar"). */
const customDoors = (w: WebLook) => {
  const d = w.ev.texts.doors.trim();
  return d && d !== BASE_TEXTS.doors && !/confirmar/i.test(d) ? d : '';
};
const doorsPhrase = (doors: string) => (/^\d/.test(doors) ? `desde las ${doors}` : doors);

/**
 * La noche: los datos y, si el dueño deja el lineup pegado a esta sección (lo normal), el lineup abajo.
 * `artists` null = el lineup tiene su propio capítulo o está apagado.
 */
function Night({ tk, w, artists, faqOn }: { tk: Tk; w: WebLook; artists: WebLook['ev']['lineup'] | null; faqOn: boolean }) {
  const ev = tk.db.event;
  const db = tk.db.event.doorsOpen?.trim();
  const doors = customDoors(w) || (db && !/confirmar/i.test(db) ? db : '');
  const instagram = w.brand.instagram;
  const facts: [string, string][] = [
    ['Cuándo', `${dateLong(ev.date)}${doors ? `, ${doorsPhrase(doors)}` : ''}`],
    ['Dónde', `${ev.venue}${placeOf(ev.address, ', ')}`],
    ...(w.brand.ageNote ? [['Para entrar', w.brand.ageNote] as [string, string]] : []),
    ...(w.ev.genres.length ? [['Música', w.ev.genres.join(', ')] as [string, string]] : []),
  ];
  return (
    <>
      <Flyer as="h2" className="text-white">La noche</Flyer>
      <ScrollPane label="La noche" className="-mx-1 px-1 pb-16">
      <dl className="mt-4 flex flex-col">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
            <dt className="text-[14px] text-white/60">{k}</dt>
            <dd className="text-right text-[17px] font-semibold text-white">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-10 flex flex-col gap-4">
        {artists && (!artists.length
          ? <p className="flyer text-[34px] text-white">Line-up<br /><span className="text-chrome">muy pronto</span></p>
          : w.custom ? <Suspense fallback={<LoadingState label="Cargando el line-up…" />}><RichLineup artists={artists} /></Suspense>
          : <ul data-reveal-list="">{artists.map((a) => <li key={a.id}><a href={`https://instagram.com/${a.instagram}`} target="_blank" rel="noopener" className="flyer text-[34px] text-white underline-offset-4 hover:underline">{a.name}</a><span className="mt-1 block text-[15px] text-white/70">{a.role}</span></li>)}</ul>)}
        <div className="flex flex-wrap gap-2">
          {instagram && <PillLink href={`https://instagram.com/${instagram}`} target="_blank" rel="noopener" tone="outline" size="md">@{instagram}</PillLink>}
          {(tk.db.settings.venuePlan) && <MapButton tk={tk} />}
          {faqOn && <PillLink href="#preguntas" tone="outline" size="md">Preguntas</PillLink>}
        </div>
      </div>
      </ScrollPane>
    </>
  );
}

/** Mapa de mesas al final del VIP, cerrado de entrada: se despliega para ver dónde queda cada una. */
function MapDisclosure({ tables, onPick }: { tables: Record<string, MapTable>; onPick?: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Al abrir, la lista baja hasta el mapa (solo dentro de la lista, sin mover la página).
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      const el = box.current, pane = el?.closest('.ticket-list');
      if (!el || !pane) return;
      const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - 8;
      pane.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 260);
    return () => window.clearTimeout(id);
  }, [open]);
  return (
    <div ref={box} className="mt-5 pr-6">
      <button type="button" aria-expanded={open} aria-controls="vip-map" onClick={() => setOpen(!open)} className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 web-card web-card-link px-4 py-3 text-left text-white">
        <span><span className="flyer block text-[22px]">Mapa de mesas</span><span className="text-[15px] text-white/70">Dónde queda cada una en Sucht</span></span>
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ring-1 ring-white/40 transition-transform ${open ? '-rotate-90' : 'rotate-90'}`}><Icon name="chevron" size={18} /></span>
      </button>
      <div id="vip-map" aria-hidden={!open} inert={!open || undefined} className={`disclosure-motion ${open ? 'is-open' : ''}`}>
        <div className="min-h-0 overflow-hidden"><Suspense fallback={null}><VenueMap tables={tables} onPick={onPick} className="mx-auto max-w-[420px] pt-4" /></Suspense></div>
      </div>
    </div>
  );
}

/** El plano de la sede de esta noche, en grande, para ubicar barra, pista y mesas. */
function MapButton({ tk, label }: { tk: Tk; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  const [zoom, setZoom] = useState(false);
  const vinicius = tk.db.settings.venuePlan?.layout === 'legacy_vinicius';
  const plan = tk.db.settings.venuePlan;
  const title = tk.db.event.venue ? `Mapa de ${tk.db.event.venue}` : 'Mapa del lugar';
  useEffect(() => setMounted(true), []);
  // El diálogo va fuera de la tira de capítulos: si no, al abrirse la tira se desplaza y lo oculta.
  return (
    <>
      <Pill tone="outline" size="md" onClick={() => ref.current?.showModal()}>{label ?? title}</Pill>
      {mounted && createPortal(<dialog ref={ref} aria-label={title} onClose={() => setZoom(false)} onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }} className="m-auto w-[min(720px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] overflow-y-auto web-card web-card-xl p-5 text-white backdrop:bg-black/80">
        <div className="sticky -top-5 z-10 -mx-5 -mt-5 mb-3 flex items-center justify-between gap-3 bg-surface px-5 py-4">
          <Flyer as="h2" size="md">{title}</Flyer>
          <Pill size="icon" tone="outline" onClick={() => ref.current?.close()} aria-label="Cerrar el mapa"><Icon name="close" size={20} /></Pill>
        </div>
        {plan?.layout === 'image' ? <div className="relative mx-auto w-fit">
          <img src={plan.image} alt={title} className="block max-w-full" />
          {plan.tables?.map((spot) => {
            const line = tk.lines.find((l) => l.t.id === spot.ticketTypeId);
            if (!line) return null;
            return <button key={spot.ticketTypeId} type="button"
              className="absolute grid min-h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-bg px-1 text-xs font-bold text-white ring-2 ring-chrome disabled:opacity-60"
              style={{ left: `${spot.x}%`, top: `${spot.y}%` }} aria-pressed={line.q > 0}
              disabled={tk.closed || (!line.q && tk.maxFor(line) < 1)} onClick={() => tk.change(line.t.id, line.q ? -line.q : 1)}>
              {line.t.name}
            </button>;
          })}
        </div> : vinicius ? <>
          <Pill tone="outline" size="head" aria-pressed={zoom} onClick={() => setZoom(!zoom)} className="mb-3">{zoom ? 'Ajustar a pantalla' : 'Ampliar plano'}</Pill>
          <div className="overflow-x-auto overscroll-contain rounded-[var(--radius-box)]" tabIndex={zoom ? 0 : undefined} role="region" aria-label="Plano de Vinicius">
            <div className={zoom ? 'w-[757px]' : 'w-full'}><Suspense fallback={null}><ViniciusMap /></Suspense></div>
          </div>
        </> : <Suspense fallback={null}><VenueMap tables={mapTables(tk.lines)} /></Suspense>}
      </dialog>, document.body)}
    </>
  );
}

function Loading({ error }: { error?: string | null }) {
  return error
    ? <p className="my-auto text-center text-[17px] text-white/85">No pudimos cargar las entradas. Revisá tu conexión y volvé a abrir la página.</p>
    : <LoadingState label="Cargando las entradas…" className="my-auto" />;
}

export default withBoundary(StoryLanding, 'web:portada');
