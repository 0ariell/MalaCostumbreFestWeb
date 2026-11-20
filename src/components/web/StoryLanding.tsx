import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { available, batchRules, batchState, soldPrice, unitCredit, unitFee, unitPrice } from '@/lib/domain/batches';
import type { Batch } from '@/lib/domain/types';
import { money } from '@/lib/domain/money';
import { EVENT_CONTENT as E } from '@/config/event';
import { Icon } from '@/components/ui/Icon';
import { withBoundary } from '@/lib/monitoring';
import { useTickets, type Line } from './useTickets';
import { ChapterRail, Flyer, Pill, PillLink, Plate } from './ui';
import { CartBar } from './CartBar';
import { TicketCardIcon, ticketCardIcon } from '@/components/ui/TicketCardIcon';
import WebGateScreen from './WebGateScreen';
import { VenueMap, tableKey, type MapTable } from './VenueMap';
import { isSiteGateActive, siteGateDeadline } from '@/lib/domain/siteGate';
import { realEventId } from '@/config/supabase';
import { longDate } from '@/lib/data/supabase/events';
import { NightPicker, flyerDate, usePublicEvents } from './NightPicker';
import type { PublicEvent } from '@/lib/data/supabase/publicEvents';

const isSucht = (venue: string) => /sucht/i.test(venue);

/**
 * Portada: el flyer de la fiesta en capítulos que se pasan (tocando a la derecha o a la izquierda,
 * deslizando, con el teclado o tocando el nombre del capítulo). Se compra adentro; el carrito es el de
 * toda la web. Lo que apura sale de datos reales: las tandas que ya se agotaron (no se muestra "quedan N").
 * El capítulo actual lo decide lo que se ve (IntersectionObserver), no una animación: la tira no se desfasa.
 */
function StoryLanding() {
  const tk = useTickets();
  const db = tk.db;
  const gateUntil = siteGateDeadline(db.settings);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!gateUntil) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [gateUntil]);
  const gateActive = isSiteGateActive(db.settings, now);
  useEffect(() => {
    if (!tk.load.ready) return;
    document.querySelectorAll<HTMLElement>('[data-public-when-open]').forEach((element) => {
      element.toggleAttribute('hidden', gateActive);
    });
  }, [gateActive, tk.load.ready]);
  if (!tk.load.ready) return <EntryLoading error={tk.load.error} />;
  if (gateActive) return <WebGateScreen until={db.settings.siteGateUntil!} />;
  return <LandingContent tk={tk} />;
}

function EntryLoading({ error }: { error?: string }) {
  return (
    <main className="relative flex min-h-[calc(100svh-56px-var(--top-marquee))] items-center justify-center overflow-hidden px-5 py-16">
      <div className="smoke pointer-events-none absolute inset-0 opacity-75" aria-hidden="true" />
      <div className="relative flex max-w-md flex-col items-center text-center" role="status" aria-live="polite">
        <img src="/brand/logo-mala-costumbre.jpg" alt="Mala Costumbre" width="420" height="228" className="logo-blend w-full max-w-[320px]" />
        {error ? (
          <>
            <p className="mt-6 text-[17px] text-chrome">No pudimos comprobar si la web está disponible.</p>
            <button type="button" className="mt-5 min-h-11 rounded-full border border-white/40 px-5 text-sm font-semibold text-white hover:bg-white/10" onClick={() => location.reload()}>Reintentar</button>
          </>
        ) : (
          <div className="mt-7 flex items-center gap-3 text-sm font-semibold tracking-[.12em] text-chrome uppercase">
            <span className="size-2 animate-pulse rounded-full bg-chrome" aria-hidden="true" />
            Preparando la noche
          </div>
        )}
      </div>
    </main>
  );
}

function LandingContent({ tk }: { tk: Tk }) {
  const { lines, load } = tk;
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

  const chapters: { name: string; node: ReactNode }[] = [
    { name: 'Fecha', node: <Cover tk={tk} common={common} vip={vip} nights={nights} next={() => go(1)} /> },
    { name: 'Entradas', node: <Batches tk={tk} common={common} presale={presale} toVip={vip.length ? () => go(2) : undefined} vipNote={vipNoteOf(vip)} /> },
    ...(vip.length ? [{ name: 'VIP', node: <Vip tk={tk} vip={vip} /> }] : []),
    { name: 'La noche', node: <Night tk={tk} /> },
  ];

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
    <div id="entradas" className="scroll-mt-14">
    <DesktopLanding tk={tk} common={common} vip={vip} presale={presale} nights={nights} />
    <section
      aria-roledescription="carrusel"
      aria-label="Mala Costumbre, la fiesta en capítulos"
      className="relative h-[calc(100svh-56px-var(--top-marquee))] min-h-[620px] bg-black lg:hidden"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}
    >
      <div className="relative mx-auto flex h-full w-full flex-col overflow-hidden bg-black">
        <div className="absolute inset-x-0 top-0 z-30 px-5 pt-3">
          <ChapterRail items={chapters.map((c) => c.name)} current={cur} label="Capítulos" onSelect={go} />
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
  );
}

function SideArrow({ dir, hidden, onClick }: { dir: -1 | 1; hidden: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={dir < 0 ? 'Capítulo anterior' : 'Capítulo siguiente'} tabIndex={hidden ? -1 : undefined} aria-hidden={hidden || undefined} className={`absolute top-1/2 z-30 grid h-20 w-5 -translate-y-1/2 cursor-pointer place-items-center text-white transition-opacity ${dir < 0 ? 'left-0' : 'right-0'} ${hidden ? 'pointer-events-none opacity-0' : ''}`}><span className={dir < 0 ? 'rail-nudge-l' : 'rail-nudge-r'}><span className={`block ${dir < 0 ? 'rotate-180' : ''}`}><Icon name="chevron" size={22} /></span></span></button>;
}

type Tk = ReturnType<typeof useTickets>;

function DesktopLanding({ tk, common, vip, presale, nights }: { tk: Tk; common: Line[]; vip: Line[]; presale: boolean; nights: PublicEvent[] }) {
  const ev = tk.db.event;
  const [category, setCategory] = useState<'general' | 'vip'>('general');
  return (
    <section aria-label="Fecha y entradas de Mala Costumbre" className="relative hidden overflow-hidden lg:block">
      <div aria-hidden className="smoke pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1.15fr)_minmax(400px,.85fr)] items-start gap-12 px-10 py-10 xl:gap-20 xl:px-16">
        <div className="flex min-w-0 flex-col pt-6">
          <NightPicker list={nights} className="mb-6" />
          <picture>
            <source type="image/webp" srcSet="/brand/logo-mala-costumbre-620.webp 620w, /brand/logo-mala-costumbre-840.webp 840w" sizes="(min-width:1280px) 600px, 50vw" />
            <img src="/brand/logo-mala-costumbre.jpg" alt="Mala Costumbre by TTF" width="840" height="455" className="logo-blend w-full max-w-[540px]" fetchPriority="high" />
          </picture>
          <h1 className="flyer mt-2 text-[clamp(64px,6.4vw,100px)]">{longDate(ev.date).split(' ')[0]} {flyerDate(ev.date).split(' ')[1]}<span className="mt-2 block text-chrome">{ev.venue}.</span></h1>
          <p className="mt-5 max-w-[26ch] text-[22px] leading-snug">La noche se nos hizo<br />mala costumbre…</p>
          <div className="mt-6 flex items-center gap-6"><Countdown to={ev.date} /><span className="max-w-[15ch] text-sm text-muted">Mayores de 18.<br />QR y DNI físico.</span></div>
          <PillLink href="#preguntas" size="head" tone="outline" className="mt-6 self-start">Preguntas frecuentes</PillLink>
        </div>
        <div className="flex h-[clamp(590px,calc(100vh-160px),800px)] min-h-0 flex-col overflow-hidden web-card web-card-xl web-card-glass p-6 xl:p-8">
          {vip.length > 0 && <div role="group" aria-label="Tipo de entrada" className="mb-6 grid grid-cols-2 gap-2 rounded-full border border-line p-1">
            {(['general', 'vip'] as const).map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`min-h-11 cursor-pointer rounded-full px-4 text-sm font-bold ${category === c ? 'bg-chrome text-black' : 'text-white hover:bg-white/10'}`}>{c === 'general' ? 'General' : 'Mesas y VIP'}</button>)}
          </div>}
          {category === 'vip' && vip.length ? <Vip tk={tk} vip={vip} /> : <Batches tk={tk} common={common} presale={presale} />}
        </div>
      </div>
      <div className="relative mx-auto grid max-w-[1400px] grid-cols-3 gap-10 border-t border-line px-16 py-8 text-sm">
        <p className="text-muted">Fecha<span className="mt-1 block font-semibold text-white">{dateLong(ev.date)}</span></p>
        <p className="text-muted">Lugar<span className="mt-1 block font-semibold text-white">{ev.venue}{placeOf(ev.address, ' · ')}</span></p>
        <p className="text-muted">Ingreso<span className="mt-1 block font-semibold text-white">Mayores de 18, con DNI físico</span></p>
      </div>
    </section>
  );
}

/** Lo que más apura, con datos reales: la tanda activa con pocos lugares o las tandas que ya se fueron. */
function urgency(common: Line[]): string | null {
  const gone = common.flatMap((l) => l.all).filter((b) => available(b) <= 0).length;
  return gone ? (gone === 1 ? 'Ya se fue la primera tanda' : `Ya se fueron ${gone} tandas`) : null;
}

function Cover({ tk, common, vip, nights, next }: { tk: Tk; common: Line[]; vip: Line[]; nights: PublicEvent[]; next: () => void }) {
  const ev = tk.db.event;
  const active = [...common, ...vip].map((l) => l.b).filter((b): b is Batch => !!b);
  const from = active.filter((b) => !b.free).map((b) => unitPrice(b) + unitFee(b)).sort((a, b) => a - b)[0];
  const freeOpen = active.some((b) => b.free);
  const alert = tk.load.ready ? urgency(common) : null;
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
  return (
    <>
      <div aria-hidden className="smoke absolute inset-0 opacity-90" />
      {/* Fecha, precio y compra van primero: es lo que entra en la vista previa de los anuncios de Instagram. */}
      <div className="relative flex flex-col items-center gap-3 pt-1">
        <NightPicker list={nights} className="w-full justify-center" />
        <h1 className="flyer text-center text-[clamp(36px,10.5vw,50px)] leading-none text-white">{flyerDate(ev.date)} · {ev.venue}</h1>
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
      <div className="board-frame relative mt-4 flex flex-1 flex-col items-center px-4 pt-3 pb-5">
        <picture className="block w-full">
          <source type="image/webp" srcSet="/brand/logo-mala-costumbre-620.webp 620w, /brand/logo-mala-costumbre-840.webp 840w" sizes="(min-width: 1024px) 440px, 92vw" />
          <img src="/brand/logo-mala-costumbre.jpg" alt="Mala Costumbre by TTF" width="840" height="455" className="logo-blend mx-auto w-full max-w-[300px]" fetchPriority="high" />
        </picture>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4">
          <p className="text-center text-[15px] text-chrome">La noche se nos hizo mala costumbre…</p>
          <Countdown to={ev.date} />
        </div>
      </div>
    </>
  );
}

/** Cuenta regresiva en una placa: días, horas, minutos. */
function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const ms = Math.max(0, new Date(to).getTime() - now);
  const parts: [number, string][] = [[Math.floor(ms / 864e5), 'días'], [Math.floor(ms / 36e5) % 24, 'horas'], [Math.floor(ms / 6e4) % 60, 'min']];
  if (!ms) return <Plate className="flyer px-6 py-3 text-[34px]">La noche ya empezó</Plate>;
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

function Batches({ tk, common, presale, toVip, vipNote }: { tk: Tk; common: Line[]; presale: boolean; toVip?: () => void; vipNote?: string }) {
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
          <span><span className="flyer block text-[22px]">¿Vienen en grupo?</span><span className="text-[15px] text-white/70">{vipNote ?? 'Mesas y vouchers VIP, con consumo incluido'}</span></span>
          <span className="grid size-10 shrink-0 place-items-center rounded-full ring-1 ring-white/40"><Icon name="chevron" size={18} /></span>
        </button>
      )}
    </>
  );
}

function ScrollPane({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState(false);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const check = () => setCanScroll(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    el.addEventListener('scroll', check, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', check); };
  }, []);
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={list} role="region" aria-label={label} className={`ticket-list h-full min-h-0 overflow-y-auto ${className}`}>{children}</div>
      <button type="button" aria-label={`Ver más ${label.toLowerCase()}`} aria-hidden={!canScroll || undefined} tabIndex={canScroll ? undefined : -1} onClick={() => list.current?.scrollBy({ top: Math.max(120, list.current.clientHeight * 0.7), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })} className={`absolute bottom-1 left-1/2 grid size-11 -translate-x-1/2 cursor-pointer place-items-center rounded-full border border-white bg-white text-black shadow-lg transition-opacity duration-300 hover:bg-chrome ${canScroll ? 'opacity-100' : 'pointer-events-none opacity-0'}`}><span className="block rotate-90"><Icon name="chevron" size={22} /></span></button>
    </div>
  );
}

/** Vendida: se agotó en la web o el dueño la marcó como vendida por fuera. */
const isSoldOut = (l: Line) => !!l.t.soldOutside || (!l.b && l.all.length > 0 && l.all.every((b) => available(b) <= 0));

const vipNoteOf = (vip: Line[]) => {
  const v = vipSummary(vip);
  return !v.allSold ? undefined : v.othersOpen ? 'Mesas sold out. Quedan vouchers VIP' : 'VIP sold out';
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

function Vip({ tk, vip }: { tk: Tk; vip: Line[] }) {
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
      <Flyer as="h2" className="text-white">VIP</Flyer>
      {!allSold && <p className="mt-2 text-[16px] text-white/75">{mesas.length ? <><b className="text-white">{left === 1 ? 'Queda 1 mesa' : `Quedan ${left} de ${mesas.length} mesas`}</b>.</> : 'Acceso al VIP y consumo incluido. Un QR para todo el grupo.'}</p>}
      <ScrollPane label="Opciones VIP" className="pt-4 pb-16">
      {allSold && (
        <div role="status" className="mr-6 mb-2 rounded-[18px] border border-chrome/25 bg-black px-5 pt-7 pb-6 text-center">
          <p className="flyer neon-sign text-[clamp(72px,22vw,104px)] leading-[.85]">Sold<br />out</p>
          <p className="mt-5 text-[17px] font-semibold text-white">{othersOpen ? 'Se vendieron todas las mesas.' : 'Se vendió todo el VIP.'}</p>
          <p className="mt-1 text-[15px] text-white/70">{othersOpen ? 'Todavía quedan vouchers VIP.' : 'Gracias a todos los que reservaron. Nos vemos en la pista.'}</p>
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
            <li key={l.t.id} className={`relative flex min-h-[112px] flex-wrap items-end justify-between gap-x-3 gap-y-2 rounded-[18px] border-2 px-4 py-4 transition-transform ${off ? 'border-white/10 bg-[#100d16] opacity-65' : chosen ? 'border-chrome bg-chrome text-black' : 'border-white/20 bg-[#17111f] hover:-translate-y-0.5'}`}>
              <TicketCardIcon name={l.t.cardIcon} className="absolute -right-4 -top-2 z-10" />
              <span className={`min-w-0 flex-[1_1_150px] ${icon ? 'pr-8' : ''}`}>
                <span className={`flyer block text-[22px] leading-none ${off ? 'text-white/50' : chosen ? '' : 'text-white'}`}>{l.t.name}</span>
                <span className={`num mt-1.5 block text-[17px] font-extrabold ${off ? 'text-white/50' : chosen ? 'text-black' : 'text-white'}`}>{off ? 'No disponible' : money(unitPrice(l.b!) + unitFee(l.b!))}</span>
                {l.b && unitFee(l.b) > 0 && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>Incluye {money(unitFee(l.b))} de cargo de servicio.</span>}
                <span className={`mt-1 block text-[13px] leading-snug ${chosen ? 'text-black/70' : 'text-white/65'}`}>{l.t.peoplePerUnit} personas{credit ? `, ${money(credit)} de consumo` : ''}</span>
                {[l.t.detail, l.b?.description].map((x) => x?.trim()).filter(Boolean).map((x) => <span key={x} className={`mt-0.5 block text-[13px] leading-snug ${chosen ? 'text-black/70' : 'text-white/65'}`}>{x}</span>)}
                {credit > 0 && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>El saldo vale solo esa noche.</span>}
                {l.b?.entryUntil && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>Entrás hasta las {l.b.entryUntil}.</span>}
              </span>
                <span className="ml-auto flex shrink-0 flex-col items-end">
                {!off && !tk.closed && (l.t.kind === 'mesa' && !tk.owner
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
                  <span className="flyer rounded-full border border-chrome/45 px-2.5 pt-1 pb-[3px] text-[14px] text-chrome">{l.t.kind === 'mesa' ? 'Vendida' : 'Agotado'}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {mesas.length > 0 && <MapDisclosure tables={tables} onPick={tk.closed ? undefined : pick} />}
      </ScrollPane>
    </>
  );
}

function Stepper({ l, max, change, light = false }: { l: Line; max: number; change: (id: string, d: number) => void; light?: boolean }) {
  const tone = light ? 'bg-white text-black' : 'bg-black text-white';
  return l.q === 0 ? (
    <button type="button" disabled={max < 1} className={`h-11 cursor-pointer rounded-full px-5 text-[16px] font-bold disabled:opacity-30 ${tone}`} onClick={() => change(l.t.id, 1)} aria-label={`Agregar ${l.t.name}`}>Agregar</button>
  ) : (
    <span className={`flex h-11 items-center rounded-full ${tone}`}>
      <button type="button" className="grid size-11 cursor-pointer place-items-center text-xl font-bold" onClick={() => change(l.t.id, -1)} aria-label={`Quitar ${l.t.name}`}>−</button>
      <span className="num w-6 text-center text-[18px] font-bold" aria-live="polite">{l.q}</span>
      <button type="button" className="grid size-11 cursor-pointer place-items-center text-xl font-bold disabled:opacity-30" disabled={l.q >= max} onClick={() => change(l.t.id, 1)} aria-label={`Agregar otra ${l.t.name}`}>+</button>
    </span>
  );
}

/** "Viernes 27 de noviembre" (sin la hora: la apertura va aparte). */
const dateLong = (iso: string) => longDate(iso);

/** La dirección sale de Datos del evento (panel); si todavía no está, se muestra solo el lugar. */
const placeOf = (address: string | undefined, sep: string) => !address?.trim() || /confirmar/i.test(address) ? '' : `${sep}${address.trim().replace(/\.$/, '')}`;

function Night({ tk }: { tk: Tk }) {
  const ev = tk.db.event;
  // El line-up cargado es el de la fiesta principal; las otras fechas lo anuncian después.
  const lineup = ev.id === realEventId ? E.lineup : [];
  const lineupReady = lineup.length > 0;
  const doors = tk.db.event.doorsOpen?.trim();
  const facts: [string, string][] = [
    ['Cuándo', `${dateLong(ev.date)}${doors && !/confirmar/i.test(doors) ? `, desde las ${doors}` : ''}`],
    ['Dónde', `${ev.venue}${placeOf(ev.address, ', ')}`],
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
          ? <ul data-reveal-list="">{lineup.map((a) => <li key={a.name}><a href={`https://instagram.com/${a.instagram}`} target="_blank" rel="noopener" className="flyer text-[34px] text-white underline-offset-4 hover:underline">{a.name}</a><span className="mt-1 block text-[15px] text-white/70">{a.role}</span></li>)}</ul>
          : <p className="flyer text-[34px] text-white">Line-up<br /><span className="text-chrome">muy pronto</span></p>}
        <div className="flex flex-wrap gap-2">
          <PillLink href={`https://instagram.com/${E.instagram}`} target="_blank" rel="noopener" tone="outline" size="md">@{E.instagram}</PillLink>
          {isSucht(ev.venue) && <MapButton tk={tk} />}
          <PillLink href="#preguntas" tone="outline" size="md">Preguntas</PillLink>
        </div>
      </div>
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
        <div className="min-h-0 overflow-hidden"><VenueMap tables={tables} onPick={onPick} className="mx-auto max-w-[420px] pt-4" /></div>
      </div>
    </div>
  );
}

/** El mapa de Sucht en grande, para ubicar ingreso, barra, pista y mesas. Solo para mirar. */
function MapButton({ tk }: { tk: Tk }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // El diálogo va fuera de la tira de capítulos: si no, al abrirse la tira se desplaza y lo oculta.
  return (
    <>
      <Pill tone="outline" size="md" onClick={() => ref.current?.showModal()}>Mapa de Sucht</Pill>
      {mounted && createPortal(<dialog ref={ref} aria-labelledby="venue-map-title" onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }} className="m-auto w-[min(560px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] overflow-y-auto web-card web-card-xl p-5 text-white backdrop:bg-black/80">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Flyer as="h2" size="md" id="venue-map-title">Mapa de Sucht</Flyer>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Cerrar el mapa" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full ring-1 ring-white/40 hover:bg-white/10"><Icon name="close" size={20} /></button>
        </div>
        <VenueMap tables={mapTables(tk.lines)} />
      </dialog>, document.body)}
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
