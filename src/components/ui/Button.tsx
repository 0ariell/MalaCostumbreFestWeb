import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition active:scale-[.98] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer';
const variants: Record<Variant, string> = {
  primary:
    'text-white border border-[#b79cfb] bg-gradient-to-b from-[#9d74fa] to-[#7444e8] shadow-[var(--shadow-glow)] hover:brightness-110',
  secondary: 'text-ink border border-line-strong bg-surface-2 hover:bg-surface-3',
  ghost: 'text-ink border border-transparent hover:bg-surface-2',
  danger: 'text-[#fca5a5] border border-bad/40 bg-bad/10 hover:bg-bad/20',
};
const sizes: Record<Size, string> = { sm: 'text-[13px] px-3 py-1.5', md: 'text-sm px-4 py-2.5', lg: 'text-base px-6 py-3' };

export function buttonClass(variant: Variant = 'secondary', size: Size = 'md', extra = '') {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

type Common = { variant?: Variant; size?: Size; children: ReactNode; className?: string; loading?: boolean };

export function Button({ variant, size, className = '', loading, children, disabled, ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} disabled={disabled || loading} className={buttonClass(variant, size, className)}>
      {loading && <span className="size-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden />}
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
