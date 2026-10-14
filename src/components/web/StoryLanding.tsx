import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { available, unitCredit, unitPrice } from '@/lib/domain/batches';
import type { Batch } from '@/lib/domain/types';
import { money } from '@/lib/domain/money';
import { EVENT_CONTENT as E } from '@/config/event';
import { Star } from '@/components/ui/Star';
import { Icon } from '@/components/ui/Icon';
import { withBoundary } from '@/lib/monitoring';
import { fetchCounts } from './VibeCounter';
import { useTickets, type Line } from './useTickets';

/**
 * Portada en formato historia de Instagram: la gente llega desde una historia y sigue en una.
 * Se pasa tocando (izquierda vuelve, derecha avanza), deslizando o con las flechas del teclado.
 * Se compra adentro de la historia: el carrito es el mismo que el de la lista completa de abajo.
 * "Que se agota" con datos reales: tandas agotadas tachadas, "quedan N" solo cuando quedan pocas.
 */
const AUTO_MS = 6000;

function StoryLanding() {
  const tk = useTickets();
  const { lines, load } = tk;
  const common = lines.filter((l) => l.t.sector !== 'vip');
  const vip = lines.filter((l) => l.t.sector === 'vip');
  const presale = load.ready && lines.length === 0;

  const slides: { id: string; label: string; node: ReactNode }[] = [
    { id: 'portada', label: 'Portada', node: <Cover tk={tk} common={common} next={() => go(1)} /> },
    { id: 'tandas', label: 'Entradas', node: <Batches tk={tk} common={common} presale={presale} vipNext={vip.length ? () => go(2) : undefined} /> },
    ...(vip.length ? [{ id: 'vip', label: 'VIP', node: <Vip tk={tk} vip={vip} /> }] : []),
    { id: 'encuesta', label: '¿Cornudo o infiel?', node: <Poll /> },
    { id: 'noche', label: 'La noche', node: <Night /> },
    { id: 'fin', label: 'Te esperamos', node: <End replay={() => go(0)} /> },
  ];

  const track = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  // Solo la portada avanza sola (una vez): en las demás hay precios para leer y botones para tocar.
  const [auto, setAuto] = useState(false);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setAuto(!reduce);
  }, []);

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const n = el.children.length;
    const to = Math.max(0, Math.min(n - 1, i));
    el.scrollTo({ left: to * el.clientWidth, behavior: 'smooth' });
    setCur(to);
  }, []);

  function onScroll() {
    const el = track.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== cur) { setCur(i); setAuto(false); }
  }
  function tap(side: 'prev' | 'next') { setAuto(false); go(cur + (side === 'next' ? 1 : -1)); }

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Historia de Mala Costumbre"
      className="story-stage relative h-[calc(100svh-56px)] min-h-[600px] bg-black lg:h-[min(calc(100svh-56px),940px)] lg:py-5"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') tap('next'); if (e.key === 'ArrowLeft') tap('prev'); }}
    >
      <div className="relative mx-auto flex h-full w-full flex-col overflow-hidden bg-black lg:aspect-[9/16] lg:w-auto lg:rounded-[14px] lg:border lg:border-line-strong">
        {/* Barritas de progreso, una por pantalla */}
        <div className="absolute inset-x-0 top-0 z-30 flex gap-1 px-2.5 pt-2.5" aria-hidden>
          {slides.map((s, i) => (
            <span key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
              <span
                className={`block h-full rounded-full bg-white ${i < cur ? 'w-full' : i === cur ? (auto && i === 0 ? 'story-fill' : 'w-full') : 'w-0'}`}
                style={i === cur && auto && i === 0 ? { animationDuration: `${AUTO_MS}ms`, animationPlayState: held ? 'paused' : 'running' } : undefined}
                onAnimationEnd={() => { if (auto && cur === 0) { setAuto(false); go(1); } }}
              />
            </span>
          ))}
        </div>
        {/* Cuenta, como en una historia */}
        <div className="absolute inset-x-0 top-4 z-30 flex items-center justify-between gap-3 px-3">
          <a href={`https://instagram.com/${E.instagram}`} target="_blank" rel="noopener" className="flex min-h-11 items-center gap-2.5 text-[14px]">
            <span className="story-ring grid size-9 shrink-0 place-items-center rounded-full p-[2px]">
              <span className="grid size-full place-items-center rounded-full bg-black"><Star size={13} className="text-chrome" /></span>
            </span>
            <span className="font-semibold">{E.instagram}</span>
            <span className="text-white/70">{E.dateLabel.replace(' · ', ' ').toLowerCase()}</span>
          </a>
          <a href="#entradas" className="grid size-11 place-items-center rounded-full text-white/85 hover:text-white" aria-label="Saltar la historia y ver todas las entradas">
            <Icon name="chevron" size={22} className="rotate-90" />
          </a>
        </div>

        <div
          ref={track}
          onScroll={onScroll}
          onPointerDown={() => setHeld(true)}
          onPointerUp={() => setHeld(false)}
          onPointerCancel={() => setHeld(false)}
          className="story-track flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain"
        >
          {slides.map((s, i) => (
            <article
              key={s.id}
              aria-roledescription="pantalla"
              aria-label={`${i + 1} de ${slides.length}: ${s.label}`}
              aria-hidden={i !== cur || undefined}
              inert={i !== cur || undefined}
              className="relative h-full w-full shrink-0 snap-start snap-always"
              onClick={(e) => {
                // Como en Instagram: tocar a la izquierda vuelve, en el resto avanza. Lo que es un botón o link hace lo suyo.
                if ((e.target as HTMLElement).closest('a,button,input,select,label,[role="timer"]')) return;
                const r = e.currentTarget.getBoundingClientRect();
                tap(e.clientX - r.left < r.width * 0.3 ? 'prev' : 'next');
              }}
            >
              {/* Con algo en el carrito, la barra de pago queda fija abajo: la historia le deja lugar */}
              <div className={`story-layer relative flex h-full flex-col px-5 pt-[76px] ${tk.count ? 'pb-[calc(92px+env(safe-area-inset-bottom,0px))] sm:pb-6' : 'pb-6'}`}>{s.node}</div>
            </article>
          ))}
        </div>
      </div>

      {/* Compu: flechas afuera de la historia */}
      <div className="pointer-events-none absolute inset-0 hidden items-center justify-center lg:flex">
        <div className="flex w-[calc(min(100svh-96px,900px)*9/16+168px)] justify-between">
          <button type="button" onClick={() => tap('prev')} disabled={cur === 0} aria-label="Pantalla anterior" className="pointer-events-auto grid size-12 cursor-pointer place-items-center rounded-full bg-white/90 text-black disabled:invisible"><Icon name="chevron" className="rotate-180" /></button>
          <button type="button" onClick={() => tap('next')} disabled={cur === slides.length - 1} aria-label="Pantalla siguiente" className="pointer-events-auto grid size-12 cursor-pointer place-items-center rounded-full bg-white/90 text-black disabled:invisible"><Icon name="chevron" /></button>
        </div>
      </div>
      {/* Teclado y lectores de pantalla: botones propios (se ven al enfocarlos) */}
      <div className="absolute bottom-24 left-1/2 z-40 flex -translate-x-1/2 gap-2 lg:hidden">
        <button type="button" onClick={() => tap('prev')} className="sr-only rounded-full bg-white px-4 py-2 text-black focus:not-sr-only">Pantalla anterior</button>
        <button type="button" onClick={() => tap('next')} className="sr-only rounded-full bg-white px-4 py-2 text-black focus:not-sr-only">Pantalla siguiente</button>
      </div>
      <p className="sr-only" aria-live="polite">Pantalla {cur + 1} de {slides.length}: {slides[cur]?.label}</p>
    </section>
  );
}

type Tk = ReturnType<typeof useTickets>;

/* ─── Piezas de historia: texto con fondo, como los textos de Instagram ─── */
function Strong({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`story-strong ${className}`}>{children}</span>;
}
function Hl({ children, tone = 'white', className = '' }: { children: ReactNode; tone?: 'white' | 'chrome' | 'black'; className?: string }) {
  return <span className={`story-hl story-hl-${tone} ${className}`}>{children}</span>;
}

/** Lo que más apura: la tanda activa con pocos lugares, o cuántas tandas ya se fueron. */
function urgency(common: Line[]): string | null {
  for (const l of common) {
    if (!l.b) continue;
    const left = available(l.b);
    if (left <= Math.max(15, Math.round(l.b.quota * 0.2))) return `Quedan ${left} ${l.b.free ? 'QR gratis' : 'en esta tanda'}`;
  }
  const gone = common.flatMap((l) => l.all).filter((b) => available(b) <= 0).length;
  return gone ? `${gone === 1 ? 'Ya se fue 1 tanda' : `Ya se fueron ${gone} tandas`}` : null;
}

function Cover({ tk, common, next }: { tk: Tk; common: Line[]; next: () => void }) {
  const from = common.map((l) => l.b).filter((b): b is Batch => !!b && !b.free).map(unitPrice).sort((a, b) => a - b)[0];
  const freeOpen = common.some((l) => l.b?.free);
  const alert = tk.load.ready ? urgency(common) : null;
  return (
    <>
      <div aria-hidden className="smoke absolute inset-0 -z-10 opacity-90" />
      <picture className="-mx-2 mt-2 block">
        <source type="image/webp" srcSet="/brand/logo-mala-costumbre-620.webp 620w, /brand/logo-mala-costumbre-840.webp 840w" sizes="(min-width: 1024px) 460px, 96vw" />
        <img src="/brand/logo-mala-costumbre.jpg" alt="Mala Costumbre by TTF" width="840" height="455" className="logo-blend mx-auto w-full max-w-[460px]" fetchPriority="high" />
      </picture>
      <h1 className="mt-1 text-center"><Strong className="text-[clamp(44px,13vw,64px)] text-white">Vie 20.11<br />Sucht</Strong></h1>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-4">
        <CountdownSticker to={E.startsAt} />
        {alert && <Hl tone="chrome" className="story-strong rotate-[2.5deg] text-[22px]">{alert}</Hl>}
      </div>
      <button type="button" onClick={next} className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-[17px] font-bold text-black [font-stretch:108%] active:scale-[.98]">
        {tk.load.ready && !tk.lines.length ? 'Ver cuándo abre la venta' : freeOpen ? 'Sacar mi QR gratis' : from ? `Sacar entrada · desde ${money(from)}` : 'Ver entradas'}
        <Icon name="chevron" size={18} />
      </button>
    </>
  );
}

/** Sticker de cuenta regresiva (el de Instagram): días, horas y minutos. */
function CountdownSticker({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const ms = Math.max(0, new Date(to).getTime() - now);
  const parts: [number, string][] = [[Math.floor(ms / 864e5), 'días'], [Math.floor(ms / 36e5) % 24, 'horas'], [Math.floor(ms / 6e4) % 60, 'min']];
  return (
    <div className="-rotate-2 rounded-[18px] bg-white px-5 pt-3 pb-3.5 text-center text-black shadow-[0_10px_30px_-8px_rgb(0_0_0/0.6)]" role="timer" aria-label={ms ? `Faltan ${parts[0][0]} días, ${parts[1][0]} horas y ${parts[2][0]} minutos` : 'Es hoy'}>
      <p className="story-strong text-[15px] text-[#6536ba]">Mala Costumbre</p>
      {ms ? (
        <p className="mt-1 flex items-start gap-3">
          {parts.map(([n, l], i) => (
            <span key={l} className="flex items-start gap-3">
              <span className="flex flex-col items-center">
                <span className="num text-[34px] leading-none font-extrabold [font-stretch:110%]">{String(n).padStart(2, '0')}</span>
                <span className="mt-0.5 text-[11px] font-medium text-black/60">{l}</span>
              </span>
              {i < 2 && <span className="text-[28px] leading-none font-bold text-black/30">:</span>}
            </span>
          ))}
        </p>
      ) : <p className="story-strong mt-1 text-[34px]">Es hoy</p>}
    </div>
  );
}

/** Estado de una tanda en la fila: agotada (tachada), la que se vende, o las que vienen. */
function batchState(b: Batch, active: Batch | undefined): 'gone' | 'now' | 'next' {
  if (active && b.id === active.id) return 'now';
  if (available(b) <= 0) return 'gone';
  return active && b.sortOrder < active.sortOrder ? 'gone' : 'next';
}
function batchTitle(b: Batch, typeName: string, credit: number) {
  if (b.free) return 'QR gratis';
  return credit > 0 ? 'Con consumición' : typeName.toLowerCase() === 'entrada' ? 'Entrada sola' : typeName;
}

function Batches({ tk, common, presale, vipNext }: { tk: Tk; common: Line[]; presale: boolean; vipNext?: () => void }) {
  if (!tk.load.ready) return <SlideLoading error={tk.load.error} />;
  if (presale) {
    return (
      <>
        <h2><Strong className="text-[clamp(40px,12vw,58px)] text-white">La venta<br />abre pronto</Strong></h2>
        {tk.opensAt && <p className="mt-4"><Hl tone="chrome" className="text-[19px] font-bold">Abre el {tk.opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</Hl></p>}
        <p className="mt-4 max-w-[30ch] text-[17px] text-white/85">La primera tanda es la más barata y vuela. Dejá tu cuenta lista y el día que abra comprás en segundos.</p>
        <a href="/registro?next=/%23entradas" className="mt-auto flex h-14 items-center justify-center rounded-full bg-white text-[17px] font-bold text-black">Crear mi cuenta</a>
      </>
    );
  }
  return (
    <>
      <h2><Strong className="text-[clamp(40px,12vw,58px)] text-white">Las tandas<br />vuelan</Strong></h2>
      {tk.closed && <p className="mt-3"><Hl tone="chrome" className="text-[15px] font-semibold">La venta está cerrada por ahora</Hl></p>}
      {tk.promoterName && <p className="mt-3 text-[15px] text-white/85">Te atiende <b className="text-white">{tk.promoterName}</b></p>}
      <div className="mt-5 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pb-2">
        {common.map((l) => {
          const credit = unitCredit(l.t, l.b);
          return (
            <div key={l.t.id}>
              {common.length > 1 && <p className="mb-2 text-[15px] font-semibold text-white/70">{l.t.name}</p>}
              <ol className="flex flex-col gap-2">
                {l.all.map((b) => {
                  const st = batchState(b, l.b);
                  const c = unitCredit(l.t, b);
                  const left = available(b);
                  return (
                    <li key={b.id} className={`rounded-[14px] ${st === 'now' ? 'bg-white px-4 pt-3 pb-3.5 text-black' : 'flex items-baseline justify-between gap-3 px-1 py-1 text-white'}`}>
                      {st === 'now' ? (
                        <>
                          <div className="flex items-start justify-between gap-3">
                            <p className="story-strong text-[26px]">{batchTitle(b, l.t.name, c)}</p>
                            <p className="num shrink-0 text-[26px] leading-none font-extrabold [font-stretch:110%]">{b.free ? 'Gratis' : money(unitPrice(b))}</p>
                          </div>
                          <p className="mt-1 text-[14px] text-black/70">
                            {b.free ? `Para entrar hasta las ${b.entryUntil ?? '02:30'}. Una por persona.` : credit > 0 ? `Incluye ${money(credit)} para la barra.` : l.t.description}
                          </p>
                          <div className="mt-3 flex items-center justify-between gap-3">
                            <span className={`text-[14px] font-semibold ${left <= Math.max(15, b.quota * 0.2) ? 'text-[#b4232f]' /* rojo con contraste AA sobre el sticker blanco */ : 'text-black/60'}`}>
                              {left <= Math.max(15, b.quota * 0.2) ? `Quedan ${left}` : `${Math.round(((b.quota - left) * 100) / b.quota)}% vendido`}
                            </span>
                            {!tk.closed && <Stepper l={l} max={tk.maxFor(l)} change={tk.change} />}
                          </div>
                        </>
                      ) : (
                        <>
                          <span className={`story-strong text-[20px] ${st === 'gone' ? 'text-white/45 line-through decoration-2' : ''}`}>{batchTitle(b, l.t.name, c)}</span>
                          <span className={`text-[14px] ${st === 'gone' ? 'font-semibold text-white/55' : 'text-white/75'}`}>
                            {st === 'gone' ? 'Agotada' : `Después · ${b.free ? 'gratis' : money(unitPrice(b))}`}
                          </span>
                        </>
                      )}
                    </li>
                  );
                })}
                {!l.b && <li className="px-1 text-[15px] font-semibold text-white/70">Agotado</li>}
              </ol>
            </div>
          );
        })}
      </div>
      {vipNext && (
        <button type="button" onClick={vipNext} className="mt-3 flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-white/10 px-4 text-left text-white">
          <span><span className="story-strong block text-[20px]">¿Vienen en grupo?</span><span className="text-[14px] text-white/75">Mesas y vouchers VIP con consumo incluido</span></span>
          <Icon name="chevron" size={20} />
        </button>
      )}
    </>
  );
}

function Vip({ tk, vip }: { tk: Tk; vip: Line[] }) {
  return (
    <>
      <h2><Strong className="text-[clamp(44px,13vw,64px)] text-white">VIP</Strong></h2>
      <p className="mt-2 text-[16px] text-white/80">Mesas y vouchers con acceso al VIP y consumo incluido.</p>
      <ul className="mt-5 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-2">
        {vip.map((l) => {
          const credit = unitCredit(l.t, l.b);
          const sold = !l.b;
          return (
            <li key={l.t.id} className={`flex items-center justify-between gap-3 rounded-[14px] px-4 py-3 ${sold ? 'text-white/45' : l.q ? 'bg-chrome text-black' : 'bg-white/10 text-white'}`}>
              <span className="min-w-0">
                <span className={`story-strong block text-[22px] ${sold ? 'line-through decoration-2' : ''}`}>{l.t.name}</span>
                <span className={`block text-[13px] ${l.q ? 'text-black/70' : 'text-white/70'}`}>{l.t.peoplePerUnit} personas{credit ? ` · ${money(credit)} de consumo` : ''}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="num text-[18px] font-extrabold">{sold ? 'Vendida' : money(unitPrice(l.b!))}</span>
                {!sold && !tk.closed && (l.t.kind === 'mesa'
                  ? <button type="button" className={`h-9 cursor-pointer rounded-full px-4 text-[14px] font-bold ${l.q ? 'bg-black text-white' : 'bg-white text-black'}`} onClick={() => tk.change(l.t.id, l.q ? -1 : 1)} aria-pressed={!!l.q} aria-label={`${l.q ? 'Quitar' : 'Reservar'} ${l.t.name}`}>{l.q ? 'Elegida' : 'Reservar'}</button>
                  : <Stepper l={l} max={tk.maxFor(l)} change={tk.change} dark={!l.q} />)}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Stepper({ l, max, change, dark = false }: { l: Line; max: number; change: (id: string, d: number) => void; dark?: boolean }) {
  const base = dark ? 'bg-white text-black' : 'bg-black text-white';
  return l.q === 0 ? (
    <button type="button" className={`h-10 cursor-pointer rounded-full px-5 text-[15px] font-bold ${base}`} onClick={() => change(l.t.id, 1)} aria-label={`Agregar ${l.t.name}`}>Agregar</button>
  ) : (
    <span className={`flex h-10 items-center rounded-full ${base}`}>
      <button type="button" className="grid size-10 cursor-pointer place-items-center text-xl font-bold" onClick={() => change(l.t.id, -1)} aria-label={`Quitar ${l.t.name}`}>−</button>
      <span className="num w-5 text-center text-[17px] font-bold" aria-live="polite">{l.q}</span>
      <button type="button" className="grid size-10 cursor-pointer place-items-center text-xl font-bold disabled:opacity-30" disabled={l.q >= max} onClick={() => change(l.t.id, 1)} aria-label={`Agregar otra ${l.t.name}`}>+</button>
    </span>
  );
}

/** Sticker de encuesta: el contador real de cornudos e infieles (se elige al comprar). */
function Poll() {
  const [v, setV] = useState<{ cornudo: number; infiel: number } | null>(null);
  useEffect(() => { void fetchCounts().then((r) => r && setV(r)); }, []);
  const total = v ? v.cornudo + v.infiel : 0;
  const pc = total ? Math.round(((v?.cornudo ?? 0) * 100) / total) : 50;
  const row = (label: string, n: number | undefined, p: number) => (
    <div className="relative overflow-hidden rounded-[12px] bg-black/[.06]">
      <span aria-hidden className="absolute inset-y-0 left-0 bg-violet/25" style={{ width: `${v ? p : 0}%`, transition: 'width .7s cubic-bezier(.2,.8,.2,1)' }} />
      <span className="relative flex items-center justify-between px-4 py-3.5">
        <span className="story-strong text-[24px]">{label}</span>
        <span className="num text-[18px] font-extrabold">{v ? `${p}%` : '—'}<span className="ml-2 text-[13px] font-medium text-black/55">{n ?? ''}</span></span>
      </span>
    </div>
  );
  return (
    <>
      <h2><Strong className="text-[clamp(40px,12vw,58px)] text-white">La previa<br />va así</Strong></h2>
      <div className="my-auto rotate-[-1.5deg] rounded-[20px] bg-white p-4 text-black shadow-[0_14px_40px_-10px_rgb(0_0_0/0.7)]" aria-live="polite">
        <p className="story-strong px-1 pb-3 text-center text-[28px]">¿Cornudo o infiel?</p>
        <div className="flex flex-col gap-2">
          {row('Cornudo', v?.cornudo, pc)}
          {row('Infiel', v?.infiel, 100 - pc)}
        </div>
      </div>
      <p className="text-center text-[15px] text-white/80">Lo elegís cuando sacás tu entrada. <a href="/cornudos" className="font-semibold text-white underline underline-offset-4">Ver el contador</a></p>
    </>
  );
}

function Night() {
  const lineupReady = E.lineup.some((a) => a.name !== 'TBA');
  return (
    <>
      <div aria-hidden className="smoke absolute inset-0 -z-10 opacity-60" />
      <h2><Strong className="text-[clamp(40px,12vw,58px)] text-white">La noche</Strong></h2>
      <ul className="mt-6 flex flex-col items-start gap-2.5">
        <li><Hl className="text-[19px] font-bold">{E.dateLong}</Hl></li>
        <li><Hl className="text-[19px] font-bold">{E.venue}{E.address.includes('confirmar') ? '' : `, ${E.address}`}</Hl></li>
        <li><Hl className="text-[19px] font-bold">+18 con DNI físico</Hl></li>
        <li><Hl tone="chrome" className="text-[19px] font-bold">{E.genres.join(', ')}</Hl></li>
      </ul>
      <div className="mt-auto">
        {lineupReady ? (
          <ul className="flex flex-col gap-1">{E.lineup.map((a) => <li key={a.name}><Strong className="text-[34px] text-white">{a.name}</Strong> <span className="text-[13px] text-white/70">{a.role}</span></li>)}</ul>
        ) : (
          <p><Strong className="text-[34px] text-white">Line-up</Strong><br /><Strong className="text-[34px] text-chrome">muy pronto</Strong></p>
        )}
        <a href={`https://instagram.com/${E.instagram}`} target="_blank" rel="noopener" className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-[15px] font-bold text-[#6536ba]">
          <Icon name="share" size={16} /> @{E.instagram}
        </a>
      </div>
    </>
  );
}

function End({ replay }: { replay: () => void }) {
  return (
    <>
      <div aria-hidden className="smoke absolute inset-0 -z-10" />
      <div className="my-auto text-center">
        <p><Strong className="text-[clamp(40px,12vw,58px)] text-white">Buenas vibras.<br />Buena gente.<br /><span className="text-chrome">Mala costumbre.</span></Strong></p>
      </div>
      <div className="flex flex-col gap-2">
        <a href="#entradas" className="flex h-14 items-center justify-center rounded-full bg-white text-[17px] font-bold text-black">Ver todas las entradas</a>
        <a href="#preguntas" className="flex h-12 items-center justify-center rounded-full text-[16px] font-semibold text-white ring-1 ring-white/40">Preguntas</a>
        <button type="button" onClick={replay} className="h-11 cursor-pointer text-[15px] text-white/75 underline underline-offset-4">Ver de nuevo</button>
      </div>
    </>
  );
}

function SlideLoading({ error }: { error?: string | null }) {
  return error
    ? <p className="my-auto text-center text-[17px] text-white/85">No pudimos cargar las entradas. <a href="#entradas" className="underline">Probá abajo</a></p>
    : (
      <div className="flex flex-col gap-3" role="status" aria-label="Cargando entradas">
        <span className="h-12 w-3/4 animate-pulse rounded-[10px] bg-white/15" />
        <span className="mt-4 h-32 animate-pulse rounded-[14px] bg-white/15" />
        <span className="h-8 w-2/3 animate-pulse rounded-[10px] bg-white/10" />
      </div>
    );
}

export default withBoundary(StoryLanding, 'web:historia');
