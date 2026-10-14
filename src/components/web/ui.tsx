import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * Piezas de la web pública ("El board", DESIGN.md). Toda pantalla pública se arma con esto:
 * títulos de flyer, una placa blanca para lo importante, filas con líneas finas, botones píldora
 * y la tira de capítulos (historia y compra usan la misma).
 */

/** Título de flyer: Archivo angosto y pesado. `as` define el nivel; el tamaño lo da `size`. */
export function Flyer({ as: Tag = 'h1', size = 'lg', className = '', children, id }: { as?: 'h1' | 'h2' | 'h3' | 'p' | 'span'; size?: 'xl' | 'lg' | 'md' | 'sm'; className?: string; children: ReactNode; id?: string }) {
  const sz = { xl: 'text-[clamp(48px,14vw,88px)]', lg: 'text-[clamp(40px,11vw,64px)]', md: 'text-[clamp(30px,8vw,40px)]', sm: 'text-[24px]' }[size];
  return <Tag id={id} className={`flyer ${sz} ${className}`}>{children}</Tag>;
}

type PillTone = 'solid' | 'outline' | 'chrome' | 'dark';
const pillBase = 'inline-flex items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap cursor-pointer select-none transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:active:scale-100';
const pillTone: Record<PillTone, string> = {
  solid: 'bg-white text-black hover:bg-chrome disabled:bg-transparent disabled:text-muted disabled:ring-1 disabled:ring-line-strong',
  outline: 'text-ink ring-1 ring-white/40 hover:ring-white hover:bg-white/5 disabled:text-muted disabled:ring-line',
  chrome: 'bg-chrome text-black hover:bg-white',
  dark: 'bg-black text-white hover:bg-[#1b1424]',
};
const pillSize = { lg: 'h-14 px-7 text-[17px] [font-stretch:105%]', md: 'h-12 px-5 text-[16px]', sm: 'h-10 px-4 text-[15px]' };
export const pillClass = (tone: PillTone = 'solid', size: keyof typeof pillSize = 'lg', extra = '') => `${pillBase} ${pillTone[tone]} ${pillSize[size]} ${extra}`;

export function Pill({ tone, size, className = '', loading, children, disabled, ...rest }: { tone?: PillTone; size?: keyof typeof pillSize; loading?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={pillClass(tone, size, className)}>
      {loading && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}
export function PillLink({ tone, size, className = '', children, ...rest }: { tone?: PillTone; size?: keyof typeof pillSize; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...rest} className={pillClass(tone, size, className)}>{children}</a>;
}

/** Placa blanca: el objeto importante de la pantalla. */
export function Plate({ className = '', children, as: Tag = 'div' }: { className?: string; children: ReactNode; as?: 'div' | 'section' | 'article' | 'li' }) {
  return <Tag className={`plate ${className}`}>{children}</Tag>;
}

/** Filas sobre negro, separadas por una línea fina. */
export function Rows({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-col divide-y divide-line border-y border-line ${className}`}>{children}</div>;
}
export function Row({ label, children, right, className = '' }: { label?: ReactNode; children?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={`flex min-h-14 items-center justify-between gap-4 py-3.5 ${className}`}>
      <div className="min-w-0">
        {label && <p className="text-[13px] text-muted">{label}</p>}
        {children}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

/**
 * Tira de capítulos: los nombres se tocan para ir, y una sola línea cromo avanza hasta el actual.
 * La usan la historia de la portada y la compra (Datos → Pago → Listo).
 */
export function ChapterRail({ items, current, onPick, label }: { items: string[]; current: number; onPick?: (i: number) => void; label: string }) {
  const pct = items.length > 1 ? (current / (items.length - 1)) * 100 : 100;
  return (
    <nav aria-label={label} className="w-full">
      <ol className="flex items-center justify-between gap-2">
        {items.map((it, i) => {
          const cls = `text-[13px] font-semibold whitespace-nowrap transition-colors ${i === current ? 'text-white' : i < current ? 'text-white/80' : 'text-white/60'}`;
          return (
            <li key={it} className="min-w-0">
              {onPick
                ? <button type="button" onClick={() => onPick(i)} aria-current={i === current ? 'step' : undefined} className={`${cls} min-h-9 cursor-pointer hover:text-white`}>{it}</button>
                : <span aria-current={i === current ? 'step' : undefined} className={cls}>{it}</span>}
            </li>
          );
        })}
      </ol>
      <div className="relative mt-1 h-[2px] rounded-full bg-white/15" aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full bg-chrome transition-[width] duration-300 ease-out" style={{ width: `${Math.max(pct, 4)}%` }} />
      </div>
    </nav>
  );
}

/** Opción elegible en fila (medio de pago, etc.): un punto que se llena y el texto. */
export function ChoiceRow({ checked, onClick, title, hint }: { checked: boolean; onClick: () => void; title: string; hint?: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onClick}
      className="flex min-h-16 w-full cursor-pointer items-center gap-4 py-3 text-left">
      <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full ring-2 ${checked ? 'ring-chrome' : 'ring-white/35'}`}>
        <span className={`size-3 rounded-full transition-transform ${checked ? 'scale-100 bg-chrome' : 'scale-0'}`} />
      </span>
      <span className="min-w-0">
        <span className={`block text-[17px] font-semibold ${checked ? 'text-white' : 'text-ink'}`}>{title}</span>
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
  return <div className={`board-frame mx-auto flex max-w-lg flex-col items-center gap-4 px-6 py-12 text-center sm:px-10 ${className}`}>{children}</div>;
}
