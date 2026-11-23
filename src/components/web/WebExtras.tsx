import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/ui/Icon';
import { focalPosition, safeUrl, type Artist, type FaqItem, type GalleryItem } from '@/lib/domain/webContent';
import { canPlayVideo, type DesktopBlock, type WebLook } from './webLook';
import { Flyer, ScrollPane } from './ui';

/**
 * Secciones armadas con lo publicado en "Editar la web": lineup (con fotos, horarios y destacados), fotos, preguntas,
 * video de portada y el orden de lo que va debajo de la portada en la compu. Van aparte y se bajan solo cuando hay algo
 * publicado: la portada de siempre no las paga (presupuesto de peso de e2e/web.spec.ts) y sigue igual.
 * Todo texto llega saneado (webContent.ts) y se muestra como texto; los links ya pasaron por safeUrl / cleanInstagram.
 */

const igUrl = (user: string) => `https://instagram.com/${user}`;

/** Lineup en la compu: grilla; los destacados ocupan dos columnas. */
export function LineupGrid({ artists }: { artists: Artist[] }) {
  return (
    <ul data-reveal-list="" className="mt-8 grid grid-cols-4 gap-x-6 gap-y-10">
      {artists.map((a) => (
        <li key={a.id} className={a.featured ? 'col-span-2' : undefined}>
          {a.photo && <img src={a.photo} alt={a.name} width={a.featured ? 640 : 320} height={400} loading="lazy" decoding="async"
            style={{ objectPosition: focalPosition(a.focal) }} className={`mb-4 w-full rounded-[18px] object-cover ${a.featured ? 'aspect-[8/5]' : 'aspect-[4/5]'}`} />}
          {a.instagram
            ? <a href={igUrl(a.instagram)} target="_blank" rel="noopener" className={`flyer block text-white underline-offset-4 hover:underline ${a.featured ? 'text-[64px]' : 'text-[40px]'}`}>{a.name}</a>
            : <span className={`flyer block text-white ${a.featured ? 'text-[64px]' : 'text-[40px]'}`}>{a.name}</span>}
          {a.role && <span className="mt-2 block text-[16px] text-white/70">{a.role}</span>}
          {a.time && <span className="num mt-1 block text-[15px] font-semibold text-chrome">{a.time}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Fotos: grilla liviana (carga perezosa) y una vista ampliada con anterior/siguiente, Esc y flechas del teclado. */
export function Gallery({ items, className = '' }: { items: GalleryItem[]; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const open = (i: number) => { setAt(i); ref.current?.showModal(); };
  const move = (d: number) => setAt((i) => (i + d + items.length) % items.length);
  const cur = items[Math.min(at, items.length - 1)];
  const many = items.length > 1;
  return (
    <>
      <ul className={`grid gap-2 ${className}`}>
        {items.map((g, i) => (
          <li key={g.id}>
            <button type="button" onClick={() => open(i)} aria-label={g.alt ? `Ver foto: ${g.alt}` : `Ver foto ${i + 1} de ${items.length}`}
              className="group block w-full cursor-pointer overflow-hidden rounded-[14px] bg-white/5">
              <img src={g.url} alt={g.alt} width={480} height={480} loading="lazy" decoding="async"
                className="aspect-square w-full object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.03]" />
            </button>
          </li>
        ))}
      </ul>
      {mounted && cur && createPortal(
        <dialog ref={ref} aria-label="Fotos" onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}
          onKeyDown={(e) => { if (!many) return; if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1); }}
          className="web-lightbox m-auto w-[min(1100px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-hidden bg-transparent p-0 text-white">
          <figure className="flex flex-col items-center gap-3">
            <img key={cur.id} src={cur.url} alt={cur.alt} width={1100} height={800} decoding="async" className="max-h-[calc(100dvh-140px)] w-auto max-w-full rounded-[14px] object-contain" />
            <figcaption className="flex w-full items-center justify-between gap-3 px-1 text-[15px]">
              <span className="min-w-0 text-white/80">{cur.alt}</span>
              {many && <span className="num shrink-0 text-white/60" aria-live="polite">{at + 1} / {items.length}</span>}
            </figcaption>
          </figure>
          <div className="mt-3 flex items-center justify-center gap-3">
            {many && <button type="button" onClick={() => move(-1)} aria-label="Foto anterior" className="grid size-12 cursor-pointer place-items-center rounded-full bg-black/60 ring-1 ring-white/40 hover:bg-white/10"><span className="block rotate-180"><Icon name="chevron" size={20} /></span></button>}
            <button type="button" onClick={() => ref.current?.close()} aria-label="Cerrar las fotos" className="grid size-12 cursor-pointer place-items-center rounded-full bg-black/60 ring-1 ring-white/40 hover:bg-white/10"><Icon name="close" size={20} /></button>
            {many && <button type="button" onClick={() => move(1)} aria-label="Foto siguiente" className="grid size-12 cursor-pointer place-items-center rounded-full bg-black/60 ring-1 ring-white/40 hover:bg-white/10"><Icon name="chevron" size={20} /></button>}
          </div>
        </dialog>, document.body)}
    </>
  );
}

/**
 * Video de portada (detrás de la fecha y la compra). Mudo, en bucle, con la portada de la fecha como imagen mientras carga.
 * Con "reducir movimiento" o ahorro de datos queda solo la imagen. Se puede pausar (se mueve más de 5 segundos).
 */
export function HeroMedia({ video, poster: rawPoster, buttonClass = 'right-3 bottom-3' }: { video: string; poster?: string; buttonClass?: string }) {
  // La portada de la fecha (Panel → Datos del evento) mientras carga el video.
  const poster = safeUrl(rawPoster);
  const ref = useRef<HTMLVideoElement>(null);
  const [play] = useState(canPlayVideo);
  const [paused, setPaused] = useState(false);
  const shade = <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-bg/75 via-bg/45 to-bg/90" />;
  if (!play) return poster ? <><img src={poster} alt="" aria-hidden width={1080} height={1350} decoding="async" className="absolute inset-0 size-full object-cover" />{shade}</> : null;
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) { void v.play().catch(() => {}); setPaused(false); } else { v.pause(); setPaused(true); }
  };
  return (
    <>
      <video ref={ref} src={video} poster={poster || undefined} autoPlay muted loop playsInline preload="auto" aria-hidden tabIndex={-1}
        className="absolute inset-0 size-full object-cover" />
      {shade}
      <button type="button" onClick={toggle} aria-label={paused ? 'Reanudar el video' : 'Pausar el video'}
        className={`absolute z-20 grid size-11 cursor-pointer place-items-center rounded-full bg-black/50 text-white ring-1 ring-white/35 hover:bg-black/70 ${buttonClass}`}>
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
          {paused ? <path d="M7 5l12 7-12 7z" fill="currentColor" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />}
        </svg>
      </button>
    </>
  );
}


/**
 * Lineup. Sin fotos ni horarios es la lista de siempre (nombre de flyer y lo que hace). Los destacados van más grandes;
 * con foto, la foto a la izquierda; el horario, en cromo abajo del nombre.
 */
export function RichLineup({ artists, className = '' }: { artists: Artist[]; className?: string }) {
  return (
    <ul data-reveal-list="" className={className}>
      {artists.map((a) => {
        const name = a.instagram
          ? <a href={igUrl(a.instagram)} target="_blank" rel="noopener" className={`flyer text-white underline-offset-4 hover:underline ${a.featured ? 'text-[48px] decoration-violet' : 'text-[34px]'}`}>{a.name}</a>
          : <span className={`flyer text-white ${a.featured ? 'text-[48px]' : 'text-[34px]'}`}>{a.name}</span>;
        const text = <>
          {name}
          {a.role && <span className="mt-1 block text-[15px] text-white/70">{a.role}</span>}
          {a.time && <span className="num mt-1 block text-[14px] font-semibold text-chrome">{a.time}</span>}
        </>;
        if (!a.photo) return <li key={a.id} className={a.featured ? 'py-1' : undefined}>{text}</li>;
        const size = a.featured ? 104 : 64;
        return (
          <li key={a.id} className="flex items-center gap-4 py-2">
            <img src={a.photo} alt={a.name} width={size} height={size} loading="lazy" decoding="async"
              style={{ objectPosition: focalPosition(a.focal) }} className={`shrink-0 rounded-[14px] object-cover ${a.featured ? 'size-[104px]' : 'size-16'}`} />
            <span className="min-w-0">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Preguntas frecuentes: el acordeón de siempre (details/summary: teclado y lectores de pantalla de serie). */
export function FaqSection({ items }: { items: FaqItem[] }) {
  return (
    <section id="preguntas" className="mx-auto grid max-w-5xl scroll-mt-16 gap-8 px-5 pt-20 lg:grid-cols-[1fr_1.6fr] lg:pt-28">
      <h2 data-web-long-title className="flyer text-[clamp(48px,10vw,88px)]">Preguntas</h2>
      <div className="border-t border-line">
        {items.map((f) => (
          <details key={f.id} className="group border-b border-line">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] font-semibold hover:text-chrome">
              {f.q}
              <span className="grid size-8 shrink-0 place-items-center rounded-full ring-1 ring-white/30 transition-transform group-open:rotate-45" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="size-4"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </span>
            </summary>
            <p className="max-w-[62ch] pb-6 text-[16px] whitespace-pre-line text-muted">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** Lineup en su propio capítulo (cuando el dueño lo separa de La noche). */
export function LineupChapter({ artists }: { artists: Artist[] }) {
  return (
    <>
      <Flyer as="h2" className="text-white">Line-up</Flyer>
      {artists.length
        ? <ScrollPane label="Line-up" className="pt-5 pb-16"><RichLineup artists={artists} className="flex flex-col gap-4" /></ScrollPane>
        : <p className="flyer mt-6 text-[34px] text-white">Muy<br /><span className="text-chrome">pronto</span></p>}
    </>
  );
}

/** Fotos como capítulo del celular. */
export function GalleryChapter({ items }: { items: GalleryItem[] }) {
  return <><Flyer as="h2" className="text-white">Fotos</Flyer><ScrollPane label="Fotos" className="pt-5 pb-16"><Gallery items={items} className="grid-cols-2" /></ScrollPane></>;
}

/** Debajo de la portada, en el orden publicado. En el celular solo las preguntas (lo demás son capítulos). */
export function PostSections({ blocks, look, night }: { blocks: DesktopBlock[]; look: WebLook; night: ReactNode }) {
  const artists = look.ev.lineup.filter((a) => !a.hidden);
  return <>{blocks.map((b) => {
    if (b === 'preguntas') return <FaqSection key={b} items={look.brand.faq.filter((f) => !f.hidden)} />;
    if (b === 'noche') return <div key={b} className="mt-20 hidden lg:block">{night}</div>;
    const [id, title] = b === 'lineup' ? ['lineup-titulo', 'Line-up'] : ['fotos-titulo', 'Fotos'];
    return (
      <section key={b} aria-labelledby={id} className="mx-auto hidden max-w-5xl px-5 pt-28 lg:block">
        <h2 id={id} className="flyer text-[clamp(48px,6vw,88px)]">{title}</h2>
        {b === 'lineup' ? <LineupGrid artists={artists} /> : <Gallery items={look.ev.gallery} className="mt-8 grid-cols-4" />}
      </section>
    );
  })}</>;
}
