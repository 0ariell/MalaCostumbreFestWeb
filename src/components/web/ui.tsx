import { useEffect, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { LoadingGlyph } from '@/components/ui/LoadingState';

/**
 * Piezas de la web pública ("El board", DESIGN.md). Toda pantalla pública se arma con esto:
 * títulos de flyer, una placa blanca para lo importante, filas con líneas finas, botones píldora
 * y la tira de capítulos (historia y compra usan la misma).
 */

/** Título de flyer: Archivo angosto y pesado. `as` define el nivel; el tamaño lo da `size`. */
export function Flyer({ as: Tag = 'h1', size = 'lg', className = '', children, id }: { as?: 'h1' | 'h2' | 'h3' | 'p' | 'span'; size?: 'xl' | 'lg' | 'md' | 'sm'; className?: string; children: ReactNode; id?: string }) {
  const sz = { xl: 'text-[clamp(48px,14vw,88px)]', lg: 'text-[clamp(40px,11vw,64px)]', md: 'text-[clamp(30px,8vw,40px)]', sm: 'text-[24px]' }[size];
  return <Tag id={id} data-reveal="" className={`flyer ${sz} ${className}`}>{children}</Tag>;
}

// Forma de los botones: `--web-btn-radius` ("Editar la web": píldora, redondeado o recto). Sin tema, píldora como siempre.
type PillTone = 'solid' | 'outline' | 'chrome' | 'dark' | 'quiet';
const pillBase = 'web-action inline-flex max-w-full items-center justify-center gap-2 text-center font-bold leading-tight';
const pillTone: Record<PillTone, string> = {
  solid: 'bg-white text-black hover:bg-chrome hover:text-on-chrome',
  outline: 'text-ink ring-1 ring-current/55 hover:ring-current hover:bg-ink/5',
  chrome: 'bg-chrome text-on-chrome hover:brightness-95',
  dark: 'bg-[#0b0812] text-[#fff] hover:bg-[#1b1424]',
  quiet: 'text-muted hover:bg-ink/5 hover:text-ink',
};
const pillSize = { lg: 'min-h-14 px-7 py-2 text-[17px] [font-stretch:105%]', md: 'min-h-12 px-5 py-2 text-base', sm: 'min-h-11 px-4 py-1.5 text-[15px]', head: 'min-h-11 px-3 py-1.5 text-sm', icon: 'size-11 shrink-0 rounded-full' };
export const pillClass = (tone: PillTone = 'solid', size: keyof typeof pillSize = 'lg', extra = '') =>
  `${pillBase} ${size === 'icon' ? '' : 'rounded-[var(--web-btn-radius,9999px)]'} ${pillTone[tone]} ${pillSize[size]} ${extra}`;

export function Pill({ type = 'button', tone, size, className = '', loading, children, disabled, ...rest }: { tone?: PillTone; size?: keyof typeof pillSize; loading?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button data-reveal="" {...rest} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={pillClass(tone, size, className)}>
      {loading && <LoadingGlyph className="loading-glyph-button" />}
      {children}
    </button>
  );
}
export function PillLink({ tone, size, className = '', children, ...rest }: { tone?: PillTone; size?: keyof typeof pillSize; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a data-reveal="" {...rest} className={pillClass(tone, size, className)}>{children}</a>;
}

/** Placa blanca: el objeto importante de la pantalla. */
export function Plate({ className = '', children, as: Tag = 'div' }: { className?: string; children: ReactNode; as?: 'div' | 'section' | 'article' | 'li' }) {
  return <Tag className={`plate ${className}`}>{children}</Tag>;
}

/**
 * Tira de capítulos: los nombres se tocan para ir, y una sola línea cromo avanza hasta el actual.
 * La usan la historia de la portada y la compra (Datos → Pago → Listo).
 */
export function ChapterRail({ items, current, label, onSelect }: { items: string[]; current: number; label: string; onSelect?: (index: number) => void }) {
  const pct = items.length > 1 ? (current / (items.length - 1)) * 100 : 100;
  // Con capítulos tocables: una sola cápsula de vidrio y la marca cromada se desliza al capítulo actual.
  if (onSelect) return (
    <nav data-reveal="" aria-label={label} className="w-full">
      <ol className="chapter-controls relative grid rounded-full bg-ink/[.06] p-1 ring-1 ring-line-strong backdrop-blur-md before:absolute before:inset-y-1 before:left-1 before:w-[var(--chapter-width)] before:translate-x-[var(--chapter-offset)] before:rounded-full before:bg-chrome before:transition-transform before:duration-300 motion-reduce:before:transition-none"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, '--chapter-width': `calc((100% - 8px) / ${items.length})`, '--chapter-offset': `${current * 100}%` } as CSSProperties}>
        {items.map((it, i) => (
          <li key={it} className="relative min-w-0">
            <button type="button" onClick={() => onSelect(i)} aria-current={i === current ? 'step' : undefined}
              className={`web-action flex min-h-11 w-full items-center justify-center rounded-full px-1 text-[12px] leading-tight font-bold ${i === current ? 'text-on-chrome' : 'text-ink'}`}>
              {it}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
  return (
    <nav data-reveal="" aria-label={label} className="w-full">
      <ol className="flex items-center justify-between gap-2">
        {items.map((it, i) => {
          return <li key={it} aria-current={!onSelect && i === current ? 'step' : undefined} className="min-w-0 text-[13px] whitespace-nowrap">
            {<span className={i === current ? 'font-bold text-white' : i < current ? 'font-semibold text-white/80' : 'font-semibold text-white/60'}>{it}</span>}
          </li>;
        })}
      </ol><div className="relative mt-2 h-[2px] rounded-full bg-white/15" aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full bg-chrome transition-[width] duration-300 ease-out" style={{ width: `${Math.max(pct, 4)}%` }} />
      </div>
    </nav>
  );
}

/** Opción elegible en fila (medio de pago, etc.): un punto que se llena y el texto. */
export function ChoiceRow({ checked, onClick, title, hint, badge, disabled }: { checked: boolean; onClick: () => void; disabled?: boolean; title: string; hint?: string; badge?: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={checked} disabled={disabled} onClick={onClick}
      className="web-action flex min-h-16 w-full items-center gap-4 py-3 text-left disabled:cursor-not-allowed disabled:opacity-55">
      <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full ring-2 ${checked ? 'ring-chrome' : 'ring-white/35'}`}>
        <span className={`size-3 rounded-full transition-transform ${checked ? 'scale-100 bg-chrome' : 'scale-0'}`} />
      </span>
      <span className="min-w-0">
        <span className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[17px] font-semibold ${checked ? 'text-white' : 'text-ink'}`}>{title}{badge}</span>
        {hint && <span className="block text-[14px] text-muted">{hint}</span>}
      </span>
    </button>
  );
}

/** Casilla de verificación de la web: cuadrada, cromo al marcarla. */
export function Check({ id, checked, onChange, children }: { id: string; checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] text-muted">
      {/* La casilla real queda encima del dibujo, transparente: se toca, se enfoca y la leen los lectores de pantalla */}
      <span className="relative mt-0.5 grid size-6 shrink-0">
        <input id={id} type="checkbox" className="peer absolute inset-0 z-10 m-0 size-6 cursor-pointer opacity-0" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span aria-hidden className={`grid size-6 place-items-center rounded-[6px] ring-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-chrome ${checked ? 'bg-chrome ring-chrome' : 'ring-white/40'}`}>
          {checked && <svg viewBox="0 0 24 24" className="size-4 text-black"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>}
        </span>
      </span>
      <span>{children}</span>
    </label>
  );
}

/** Página de la web: ancho de lectura y aire. `wide` para compra y cuenta en la compu. */
export function WebPage({ children, wide = false, className = '' }: { children: ReactNode; wide?: boolean; className?: string }) {
  return <div className={`mx-auto w-full px-5 pt-8 sm:pt-12 ${wide ? 'max-w-5xl' : 'max-w-xl'} ${className}`}>{children}</div>;
}

/** Momento clave (compra lista, beneficio, 404): contenido centrado dentro del marco del board. */
export function Moment({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div data-reveal-list="" className={`board-frame mx-auto flex max-w-lg flex-col items-center gap-4 px-6 py-12 text-center sm:px-10 ${className}`}>{children}</div>;
}

/** Lista con desplazamiento propio dentro de un capítulo, con un botón para bajar cuando queda más abajo. */
export function ScrollPane({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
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
      <Pill size="icon" aria-label={`Ver más ${label.toLowerCase()}`} hidden={!canScroll} onClick={() => list.current?.scrollBy({ top: Math.max(120, list.current.clientHeight * 0.7), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })} className="absolute bottom-1 left-1/2 -translate-x-1/2 shadow-lg"><span className="block rotate-90"><Icon name="chevron" size={22} /></span></Pill>
    </div>
  );
}
