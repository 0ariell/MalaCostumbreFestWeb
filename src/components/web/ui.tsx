import { useEffect, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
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
type PillTone = 'solid' | 'outline' | 'chrome' | 'dark';
const pillBase = 'inline-flex items-center justify-center gap-2 rounded-[var(--web-btn-radius,9999px)] font-bold whitespace-nowrap cursor-pointer select-none transition-[background-color,color,box-shadow,transform] duration-[160ms] ease-[var(--ease-out)] active:scale-[.97] disabled:cursor-not-allowed disabled:active:scale-100';
const pillTone: Record<PillTone, string> = {
  solid: 'bg-white text-black hover:bg-chrome disabled:bg-transparent disabled:text-muted disabled:ring-1 disabled:ring-line-strong',
  outline: 'text-ink ring-1 ring-white/40 hover:ring-white hover:bg-white/5 disabled:text-muted disabled:ring-line',
  chrome: 'bg-chrome text-black hover:bg-white',
  dark: 'bg-black text-white hover:bg-[#1b1424]',
};
const pillSize = { lg: 'h-14 px-7 text-[17px] [font-stretch:105%]', md: 'h-12 px-5 text-[16px]', sm: 'h-10 px-4 text-[15px]', head: 'h-11 px-4 text-[14px]' };
export const pillClass = (tone: PillTone = 'solid', size: keyof typeof pillSize = 'lg', extra = '') => `${pillBase} ${pillTone[tone]} ${pillSize[size]} ${extra}`;

export function Pill({ tone, size, className = '', loading, children, disabled, ...rest }: { tone?: PillTone; size?: keyof typeof pillSize; loading?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button data-reveal="" {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={pillClass(tone, size, className)}>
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
      <ol className="relative grid rounded-full bg-white/[.06] p-1 ring-1 ring-white/12 shadow-[inset_0_1px_0_rgb(255_255_255/.1),0_12px_30px_-16px_var(--color-violet)] backdrop-blur-md" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        <span aria-hidden className="absolute inset-y-1 left-1 rounded-full bg-chrome shadow-[0_0_22px_-4px_var(--color-chrome)] transition-transform duration-300 ease-[var(--ease-out)] motion-reduce:transition-none" style={{ width: `calc((100% - 8px) / ${items.length})`, transform: `translateX(${current * 100}%)` }} />
        {items.map((it, i) => (
          <li key={it} className="relative min-w-0">
            <button type="button" onClick={() => onSelect(i)} aria-current={i === current ? 'step' : undefined}
              className={`flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-extrabold tracking-[.08em] whitespace-nowrap uppercase transition-colors duration-200 ${i === current ? 'text-black' : 'text-white/70 hover:text-white'}`}>
              <span className={`num text-[10px] ${i === current ? 'text-black/55' : 'text-white/35'}`}>{String(i + 1).padStart(2, '0')}</span>{it}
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
export function ChoiceRow({ checked, onClick, title, hint, badge }: { checked: boolean; onClick: () => void; title: string; hint?: string; badge?: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onClick}
      className="flex min-h-16 w-full cursor-pointer items-center gap-4 py-3 text-left">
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
      <button type="button" aria-label={`Ver más ${label.toLowerCase()}`} aria-hidden={!canScroll || undefined} tabIndex={canScroll ? undefined : -1} onClick={() => list.current?.scrollBy({ top: Math.max(120, list.current.clientHeight * 0.7), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })} className={`absolute bottom-1 left-1/2 grid size-11 -translate-x-1/2 cursor-pointer place-items-center rounded-full border border-white bg-white text-black shadow-lg transition-opacity duration-300 hover:bg-chrome ${canScroll ? 'opacity-100' : 'pointer-events-none opacity-0'}`}><span className="block rotate-90"><Icon name="chevron" size={22} /></span></button>
    </div>
  );
}
