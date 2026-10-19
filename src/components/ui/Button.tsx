import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

/**
 * Primario: sólido lila cromo con texto negro (un solo primario por pantalla).
 * Sin gradientes ni halos: la marca está en las letras, no en los botones.
 */
const base =
  'ui-button inline-flex items-center justify-center gap-2 rounded-[var(--radius-ctl)] font-semibold whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:opacity-60 disabled:cursor-not-allowed disabled:active:translate-y-0 cursor-pointer select-none';
const variants: Record<Variant, string> = {
  // Deshabilitado = solo contorno: nunca se confunde con un primario activo.
  primary: 'bg-chrome text-on-chrome border border-chrome shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] hover:bg-chrome-hover active:bg-chrome-press disabled:bg-transparent disabled:border-line-strong disabled:text-muted disabled:shadow-none',
  secondary: 'text-ink border border-line-strong bg-transparent hover:border-chrome/60 hover:bg-surface-2',
  ghost: 'text-muted border border-line-strong hover:text-ink hover:bg-surface-2',
  danger: 'text-bad-ink border border-bad/50 bg-bad/10 hover:bg-bad/20',
};
const sizes: Record<Size, string> = {
  sm: 'text-sm h-11 px-3.5 sm:h-9',
  md: 'text-[15px] h-11 px-5',
  lg: 'text-base h-[52px] px-6 [font-stretch:110%]',
};

function buttonClass(variant: Variant = 'secondary', size: Size = 'md', extra = '') {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

type Common = { variant?: Variant; size?: Size; children: ReactNode; className?: string; loading?: boolean };

export function Button({ variant, size, className = '', loading, children, disabled, ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, className)}>
      {loading && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ variant, size, className = '', children, ...rest }: Common & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a {...rest} className={buttonClass(variant, size, className)}>
      {children}
    </a>
  );
}
