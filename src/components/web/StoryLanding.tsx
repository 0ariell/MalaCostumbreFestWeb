import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { available, unitCredit, unitPrice } from '@/lib/domain/batches';
import type { Batch } from '@/lib/domain/types';
import { money } from '@/lib/domain/money';
import { EVENT_CONTENT as E } from '@/config/event';
import { Icon } from '@/components/ui/Icon';
import { withBoundary } from '@/lib/monitoring';
import { useTickets, type Line } from './useTickets';
import { ChapterRail, Flyer, Pill, PillLink, Plate } from './ui';
import { CartBar, PanelPay } from './CartBar';

/**
 * Portada: el flyer de la fiesta en capítulos que se pasan (tocando a la derecha o a la izquierda,
 * deslizando, con el teclado o tocando el nombre del capítulo). Se compra adentro; el carrito es el de
 * toda la web. Lo que apura sale de datos reales: tandas agotadas, "quedan N" solo cuando quedan pocas.
 * El capítulo actual lo decide lo que se ve (IntersectionObserver), no una animación: la tira no se desfasa.
 */
function StoryLanding() {
  const tk = useTickets();
  const { lines, load } = tk;
  const common = lines.filter((l) => l.t.sector !== 'vip');
  const vip = lines.filter((l) => l.t.sector === 'vip');
  const presale = load.ready && lines.length === 0;

  const track = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  // Mientras la tira se desliza sola hacia un capítulo, los que pasan por el medio no cuentan
  // (si no, de La noche a Fecha la línea retrocedía a saltos).
  const target = useRef<number | null>(null);
  const go = useCallback((i: number, smooth = true) => {
    const el = track.current;
    if (!el) return;
    const to = Math.max(0, Math.min(el.children.length - 1, i));
    target.current = to;
    el.scrollTo({ left: to * el.clientWidth, behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
    setCur(to);
  }, []);

  const chapters: { name: string; node: ReactNode }[] = [
    { name: 'Fecha', node: <Cover tk={tk} common={common} next={() => go(1)} /> },
    { name: 'Entradas', node: <Batches tk={tk} common={common} presale={presale} toVip={vip.length ? () => go(2) : undefined} /> },
    ...(vip.length ? [{ name: 'VIP', node: <Vip tk={tk} vip={vip} /> }] : []),
    { name: 'La noche', node: <Night ev={tk.db.event} /> },
  ];

  // Capítulo actual = el que se ve en más del 60 %: sirve para deslizar, tocar y el teclado por igual.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        // Ojo: al salir un capítulo también avisa (con isIntersecting todavía en true); solo cuenta el que entra.
        if (e.intersectionRatio < 0.6) continue;
        const i = Number((e.target as HTMLElement).dataset.i);
        if (target.current !== null && i !== target.current) continue;
        target.current = null;
        setCur(i);
      }
    }, { root: el, threshold: 0.6 });
    [...el.children].forEach((c) => io.observe(c));
    // Si la persona agarra la tira con el dedo, manda ella; y al terminar de deslizar, se suelta el destino.
    const free = () => { target.current = null; };
    el.addEventListener('pointerdown', free);
    el.addEventListener('scrollend', free);
    return () => { io.disconnect(); el.removeEventListener('pointerdown', free); el.removeEventListener('scrollend', free); };
  }, [chapters.length]);

  // Link de una pública o "ver entradas": se abre directo el capítulo de entradas.
  useEffect(() => {
    if (location.hash === '#entradas') requestAnimationFrame(() => go(1, false));
  }, [go, load.ready]);

  const step = (d: number) => go(cur + d);

  return (
    <div id="entradas" className="scroll-mt-14">
    <DesktopLanding tk={tk} common={common} vip={vip} presale={presale} />
    <section
      aria-roledescription="carrusel"
      aria-label="Mala Costumbre, la fiesta en capítulos"
      className="relative h-[calc(100svh-56px)] min-h-[620px] bg-black lg:hidden"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}
    >
      <div className="relative mx-auto flex h-full w-full flex-col overflow-hidden bg-black">
        <div className="absolute inset-x-0 top-0 z-30 px-5 pt-3">
          <ChapterRail items={chapters.map((c) => c.name)} current={cur} label="Capítulos" />
        </div>
        <SideArrow dir={-1} hidden={cur === 0} onClick={() => step(-1)} />
        <SideArrow dir={1} hidden={cur === chapters.length - 1} onClick={() => step(1)} />

        <div ref={track} className="story-track flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain">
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
                // Tocar a la izquierda vuelve; en el resto, avanza. Botones y links hacen lo suyo.
                if ((e.target as HTMLElement).closest('a,button,input,select,label')) return;
                const r = e.currentTarget.getBoundingClientRect();
                step(e.clientX - r.left < r.width * 0.3 ? -1 : 1);
              }}
            >
              <div className={`relative flex h-full cursor-pointer flex-col px-8 pt-[84px] ${tk.count ? 'pb-[calc(96px+env(safe-area-inset-bottom,0px))]' : 'pb-6'}`}>{c.node}</div>
            </article>
          ))}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">{chapters[cur]?.name}, capítulo {cur + 1} de {chapters.length}</p>
    </section>
    <GenreMarquee />
    <CartBar tk={tk} />
    </div>
  );
}

type Tk = ReturnType<typeof useTickets>;

function DesktopLanding({ tk, common, vip, presale }: { tk: Tk; common: Line[]; vip: Line[]; presale: boolean }) {
  const [category, setCategory] = useState<'general' | 'vip'>('general');
  return (
    <section aria-label="Fecha y entradas de Mala Costumbre" className="relative hidden overflow-hidden lg:block">
      <div aria-hidden className="smoke pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1.15fr)_minmax(400px,.85fr)] items-start gap-12 px-10 py-10 xl:gap-20 xl:px-16">
        <div className="flex min-w-0 flex-col pt-6">
          <picture>
            <source type="image/webp" srcSet="/brand/logo-mala-costumbre-620.webp 620w, /brand/logo-mala-costumbre-840.webp 840w" sizes="(min-width:1280px) 600px, 50vw" />
            <img src="/brand/logo-mala-costumbre.jpg" alt="Mala Costumbre by TTF" width="840" height="455" className="logo-blend w-full max-w-[540px]" fetchPriority="high" />
          </picture>
          <h1 className="flyer mt-2 text-[clamp(64px,6.4vw,100px)]">Viernes 20.11<span className="mt-2 block text-chrome">Sucht.</span></h1>
          <p className="mt-5 max-w-[26ch] text-[22px] leading-snug">La noche se nos hizo<br />mala costumbre…</p>
          <div className="mt-6 flex items-center gap-6"><Countdown to={E.startsAt} /><span className="max-w-[15ch] text-sm text-muted">Mayores de 18.<br />QR y DNI físico.</span></div>
          <PillLink href="#preguntas" size="sm" tone="outline" className="mt-6 self-start">Preguntas frecuentes</PillLink>
        </div>
        <div className="flex min-h-[590px] max-h-[800px] flex-col rounded-[22px] border border-line-strong bg-black/85 p-6 xl:p-8">
          {vip.length > 0 && <div role="group" aria-label="Tipo de entrada" className="mb-6 grid grid-cols-2 gap-2 rounded-full border border-line p-1">
            {(['general', 'vip'] as const).map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`min-h-11 cursor-pointer rounded-full px-4 text-sm font-bold ${category === c ? 'bg-chrome text-black' : 'text-white hover:bg-white/10'}`}>{c === 'general' ? 'General' : 'Mesas y VIP'}</button>)}
          </div>}
          {category === 'vip' && vip.length ? <Vip tk={tk} vip={vip} /> : <Batches tk={tk} common={common} presale={presale} />}
          <PanelPay tk={tk} />
        </div>
      </div>
      <div className="relative mx-auto grid max-w-[1400px] grid-cols-3 gap-10 border-t border-line px-16 py-8 text-sm">
        <p className="text-muted">Fecha<span className="mt-1 block font-semibold text-white">{E.dateLong}</span></p>
        <p className="text-muted">Lugar<span className="mt-1 block font-semibold text-white">{placeOf(tk.db.event)}{doorsOf(tk.db.event) && <span className="block font-normal text-muted">{doorsOf(tk.db.event)}</span>}</span></p>
        <p className="text-muted">Ingreso<span className="mt-1 block font-semibold text-white">Mayores de 18, con DNI físico</span></p>
      </div>
    </section>
  );
}

/** Cinta de géneros: corre sola y siempre se leen las tres palabras (cada vuelta entra entera en un celular). */
function GenreMarquee() {
  return <div className="overflow-hidden border-y border-line bg-chrome py-1.5 text-black">
    <p className="sr-only">{E.genres.join(', ')}</p>
    <div aria-hidden className="genre-marquee flyer flex w-max text-[26px]">
      {Array.from({ length: 8 }, (_, i) => <span key={i} className="flex shrink-0 items-center gap-4 pr-4">{E.genres.map((g) => <span key={g} className="flex items-center gap-4">{g}<span className="text-[16px]">✦</span></span>)}</span>)}
    </div>
  </div>;
}

/** Flecha al costado de la historia, a media altura: grande para tocarla con el pulgar y latiendo hacia donde va. */
function SideArrow({ dir, hidden, onClick }: { dir: -1 | 1; hidden: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={dir < 0 ? 'Capítulo anterior' : 'Capítulo siguiente'} tabIndex={hidden ? -1 : undefined} aria-hidden={hidden || undefined}
      className={`absolute top-1/2 z-30 grid h-20 w-8 -translate-y-1/2 cursor-pointer place-items-center text-white transition-opacity ${dir < 0 ? 'left-0' : 'right-0'} ${hidden ? 'pointer-events-none opacity-0' : ''}`}>
      <span className={dir < 0 ? 'rail-nudge-l' : 'rail-nudge-r'}><span className={`block ${dir < 0 ? 'rotate-180' : ''}`}><Icon name="chevron" size={30} /></span></span>
    </button>
  );
}


/** Lo que más apura, con datos reales: la tanda activa con pocos lugares o las tandas que ya se fueron. */
function urgency(common: Line[]): string | null {
  for (const l of common) {
    if (!l.b) continue;
    const left = available(l.b);
    if (left <= Math.max(15, Math.round(l.b.quota * 0.2))) return `Quedan ${left} ${l.b.free ? 'QR gratis' : 'en esta tanda'}`;
  }
  const gone = common.flatMap((l) => l.all).filter((b) => available(b) <= 0).length;
  return gone ? (gone === 1 ? 'Ya se fue la primera tanda' : `Ya se fueron ${gone} tandas`) : null;
}
const isLow = (b: Batch) => available(b) <= Math.max(15, Math.round(b.quota * 0.2));

function Cover({ tk, common, next }: { tk: Tk; common: Line[]; next: () => void }) {
  const from = common.map((l) => l.b).filter((b): b is Batch => !!b && !b.free).map(unitPrice).sort((a, b) => a - b)[0];
  const freeOpen = common.some((l) => l.b?.free);
  const alert = tk.load.ready ? urgency(common) : null;
  return (
    <>
      <div aria-hidden className="smoke absolute inset-0 opacity-90" />
      <div className="board-frame relative flex flex-1 flex-col items-center px-4 pt-6 pb-5">
        <picture className="block w-full">
          <source type="image/webp" srcSet="/brand/logo-mala-costumbre-620.webp 620w, /brand/logo-mala-costumbre-840.webp 840w" sizes="(min-width: 1024px) 440px, 92vw" />
          <img src="/brand/logo-mala-costumbre.jpg" alt="Mala Costumbre by TTF" width="840" height="455" className="logo-blend mx-auto w-full max-w-[440px]" fetchPriority="high" />
        </picture>
        <h1 className="flyer mt-1 text-center text-[clamp(46px,13vw,66px)] text-white">Vie 20.11<br />Sucht</h1>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4">
          <p className="text-center text-[15px] text-chrome">La noche se nos hizo mala costumbre…</p>
          <Countdown to={E.startsAt} />
          {alert && <p className="flyer rounded-[10px] bg-chrome px-3 pt-1.5 pb-1 text-[22px] text-black">{alert}</p>}
        </div>
      </div>
      <Pill onClick={next} className="relative mt-4 w-full">
        {tk.load.ready && !tk.lines.length ? 'Cuándo abre la venta' : freeOpen ? 'Sacar mi QR gratis' : from ? `Entradas desde ${money(from)}` : 'Ver entradas'}
        <Icon name="chevron" size={18} />
      </Pill>
    </>
  );
}

/** Cuenta regresiva en una placa: días, horas, minutos. */
function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const ms = Math.max(0, new Date(to).getTime() - now);
  const parts: [number, string][] = [[Math.floor(ms / 864e5), 'días'], [Math.floor(ms / 36e5) % 24, 'horas'], [Math.floor(ms / 6e4) % 60, 'min']];
  if (!ms) return <Plate className="flyer px-6 py-3 text-[34px]">Es hoy</Plate>;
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

function batchState(b: Batch, active: Batch | undefined): 'gone' | 'now' | 'next' {
  if (active && b.id === active.id) return 'now';
  if (available(b) <= 0) return 'gone';
  return active && b.sortOrder < active.sortOrder ? 'gone' : 'next';
}
/** Título de cada tanda tal como se cargó en el panel: con una sola tanda, el nombre del ítem; con varias, el de la tanda. */
function batchTitle(b: Batch, l: Line) {
  return l.all.length > 1 ? b.name : l.t.name;
}

/** Lo que se lee debajo del título: la descripción del panel y, aparte, lo que la tanda incluye o exige. */
function batchFacts(b: Batch, l: Line, credit: number) {
  return [
    credit > 0 ? `Incluye ${money(credit)} para la barra` : '',
    b.entryUntil ? `Entrás hasta las ${b.entryUntil}` : '',
    b.maxPerDni === 1 ? 'Una por persona' : b.maxPerDni ? `Hasta ${b.maxPerDni} por persona` : '',
  ].filter(Boolean).join(' · ');
}

/** Lugar del evento como está en Datos del evento (sin la dirección mientras diga "a confirmar"). */
const placeOf = (ev: { venue: string; address: string }) => [ev.venue, ev.address && !/confirmar/i.test(ev.address) ? ev.address : ''].filter(Boolean).join(', ');
const doorsOf = (ev: { doorsOpen: string }) => (ev.doorsOpen && !/confirmar/i.test(ev.doorsOpen) ? `Puertas ${ev.doorsOpen}` : '');

function Batches({ tk, common, presale, toVip }: { tk: Tk; common: Line[]; presale: boolean; toVip?: () => void }) {
  if (!tk.load.ready) return <Loading error={tk.load.error} />;
  if (presale) {
    return (
      <>
        <Flyer as="h2" className="text-white">La venta<br />abre pronto</Flyer>
        {tk.opensAt && <p className="flyer mt-4 text-[24px] text-chrome">Abre el {tk.opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' })} hs</p>}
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
      <div className="mt-5 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pb-2">
        {common.map((l) => (
          <ol key={l.t.id} aria-label={l.t.name} className="flex flex-col">
            {l.all.map((b) => {
              const st = batchState(b, l.b);
              const c = unitCredit(l.t, b);
              const left = available(b);
              if (st === 'now') return (
                <Plate as="li" key={b.id} className="my-2 px-4 pt-4 pb-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="flyer text-[28px]">{batchTitle(b, l)}</p>
                    <p className="num shrink-0 text-[26px] leading-none font-extrabold [font-stretch:108%]">{b.free ? 'Gratis' : money(unitPrice(b))}</p>
                  </div>
                  {l.t.description && <p className="muted mt-1.5 text-[15px]">{l.t.description}</p>}
                  {batchFacts(b, l, c) && <p className={`mt-1 text-[14px] font-semibold ${l.t.description ? 'text-black/70' : 'muted mt-1.5'}`}>{batchFacts(b, l, c)}</p>}
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className={`text-[15px] font-semibold ${isLow(b) ? 'text-[#b4232f]' : 'muted'}`}>{isLow(b) ? `Quedan ${left}` : `${Math.round(((b.quota - left) * 100) / b.quota)}% vendido`}</span>
                    {!tk.closed && <Stepper l={l} max={tk.maxFor(l)} change={tk.change} />}
                  </div>
                </Plate>
              );
              return (
                <li key={b.id} className="flex min-h-12 items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0">
                  <span className={`flyer text-[22px] ${st === 'gone' ? 'text-white/40 line-through decoration-2' : 'text-white'}`}>{batchTitle(b, l)}</span>
                  <span className={`text-[15px] ${st === 'gone' ? 'text-white/55' : 'text-white/75'}`}>{st === 'gone' ? 'Agotada' : `Después, ${b.free ? 'gratis' : money(unitPrice(b))}`}</span>
                </li>
              );
            })}
            {!l.b && <li className="py-2 text-[15px] font-semibold text-white/70">{l.t.name}: agotado</li>}
          </ol>
        ))}
      </div>
      {toVip && (
        <button type="button" onClick={toVip} className="mt-3 flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-line-strong px-4 py-3 text-left text-white hover:bg-white/5">
          <span><span className="flyer block text-[22px]">¿Vienen en grupo?</span><span className="text-[15px] text-white/70">Mesas y vouchers VIP, con consumo incluido</span></span>
          <span className="grid size-10 shrink-0 place-items-center rounded-full ring-1 ring-white/40"><Icon name="chevron" size={18} /></span>
        </button>
      )}
    </>
  );
}

function Vip({ tk, vip }: { tk: Tk; vip: Line[] }) {
  return (
    <>
      <Flyer as="h2" className="text-white">VIP</Flyer>
      <p className="mt-2 text-[16px] text-white/75">Acceso al VIP y consumo incluido. Un QR para todo el grupo.</p>
      <ul className="vip-list mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto pb-6">
        {vip.map((l) => {
          const credit = unitCredit(l.t, l.b);
          const sold = !l.b;
          const chosen = l.q > 0;
          return (
            <li key={l.t.id} className={`flex items-center justify-between gap-3 py-2.5 ${chosen ? 'plate my-1 px-3' : 'border-b border-line last:border-0'}`}>
              <span className="min-w-0">
                <span className={`flyer block text-[22px] leading-none ${sold ? 'text-white/40 line-through decoration-2' : chosen ? '' : 'text-white'}`}>{l.t.name}</span>
                <span className={`num mt-1 block text-[16px] font-extrabold ${sold ? 'text-white/50' : ''}`}>{sold ? 'Vendida' : money(unitPrice(l.b!))}</span>
                <span className={`block text-[13px] leading-snug ${chosen ? 'muted' : 'text-white/65'}`}>{[l.t.detail, `${l.t.peoplePerUnit} personas${credit ? `, ${money(credit)} de consumo` : ''}`].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end">
                {!sold && !tk.closed && (l.t.kind === 'mesa' && !tk.owner
                  ? <Pill size="sm" tone={chosen ? 'dark' : 'solid'} onClick={() => tk.change(l.t.id, chosen ? -1 : 1)} aria-pressed={chosen} aria-label={`${chosen ? 'Quitar' : 'Reservar'} ${l.t.name}`}>{chosen ? 'Elegida' : 'Reservar'}</Pill>
                  : <Stepper l={l} max={tk.maxFor(l)} change={tk.change} light={!chosen} />)}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Stepper({ l, max, change, light = false }: { l: Line; max: number; change: (id: string, d: number) => void; light?: boolean }) {
  const tone = light ? 'bg-white text-black' : 'bg-black text-white';
  return l.q === 0 ? (
    <button type="button" className={`h-11 cursor-pointer rounded-full px-5 text-[16px] font-bold ${tone}`} onClick={() => change(l.t.id, 1)} aria-label={`Agregar ${l.t.name}`}>Agregar</button>
  ) : (
    <span className={`flex h-11 items-center rounded-full ${tone}`}>
      <button type="button" className="grid size-11 cursor-pointer place-items-center text-xl font-bold" onClick={() => change(l.t.id, -1)} aria-label={`Quitar ${l.t.name}`}>−</button>
      <span className="num w-6 text-center text-[18px] font-bold" aria-live="polite">{l.q}</span>
      <button type="button" className="grid size-11 cursor-pointer place-items-center text-xl font-bold disabled:opacity-30" disabled={l.q >= max} onClick={() => change(l.t.id, 1)} aria-label={`Agregar otra ${l.t.name}`}>+</button>
    </span>
  );
}

function Night({ ev }: { ev: { venue: string; address: string; doorsOpen: string } }) {
  const lineupReady = E.lineup.some((a) => a.name !== 'TBA');
  const facts: [string, string][] = [
    ['Cuándo', [E.dateLong, doorsOf(ev)].filter(Boolean).join(' · ')],
    ['Dónde', placeOf(ev)],
    ['Para entrar', 'Mayores de 18, con DNI físico'],
    ['Música', E.genres.join(', ')],
  ];
  return (
    <>
      <Flyer as="h2" className="text-white">La noche</Flyer>
      <dl className="mt-4 flex flex-col">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
            <dt className="text-[14px] text-white/60">{k}</dt>
            <dd className="text-right text-[17px] font-semibold text-white">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-10 flex flex-col gap-4">
        {lineupReady
          ? <ul>{E.lineup.map((a) => <li key={a.name} className="flyer text-[34px] text-white">{a.name}</li>)}</ul>
          : <p className="flyer text-[34px] text-white">Line-up<br /><span className="text-chrome">muy pronto</span></p>}
        <div className="flex flex-wrap gap-2">
          <PillLink href={`https://instagram.com/${E.instagram}`} target="_blank" rel="noopener" tone="outline" size="md">@{E.instagram}</PillLink>
          <PillLink href="#preguntas" tone="outline" size="md">Preguntas</PillLink>
        </div>
      </div>
    </>
  );
}

function Loading({ error }: { error?: string | null }) {
  return error
    ? <p className="my-auto text-center text-[17px] text-white/85">No pudimos cargar las entradas. Revisá tu conexión y volvé a abrir la página.</p>
    : (
      <div className="flex flex-col gap-3" role="status" aria-label="Cargando entradas">
        <span className="h-14 w-2/3 animate-pulse rounded-[10px] bg-white/15" />
        <span className="mt-4 h-36 animate-pulse rounded-[18px] bg-white/15" />
        <span className="h-10 w-3/4 animate-pulse rounded-[10px] bg-white/10" />
      </div>
    );
}

export default withBoundary(StoryLanding, 'web:portada');
