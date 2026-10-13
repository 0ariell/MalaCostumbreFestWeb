import { useEffect, useRef, type ReactNode } from 'react';

export function Card({ children, className = '', as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article' }) {
  return <Tag className={`card p-4 sm:p-5 ${className}`}>{children}</Tag>;
}

export function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h3 className="eyebrow">{children}</h3>
      {right}
    </div>
  );
}

type Tone = 'neutral' | 'vio' | 'ok' | 'bad' | 'warn';
const tones: Record<Tone, string> = {
  neutral: 'text-muted border-line-strong',
  vio: 'text-violet-hi border-violet/50 bg-violet/12',
  ok: 'text-[#86efac] border-ok/40 bg-ok/10',
  bad: 'text-[#fca5a5] border-bad/40 bg-bad/10',
  warn: 'text-[#fcd38a] border-warn/40 bg-warn/10',
};

export function Badge({ tone = 'neutral', dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-[13px] text-muted ${className}`}>
      {label}
      {children}
      {hint && <span className="text-xs text-faint">{hint}</span>}
    </label>
  );
}

export function Progress({ value, max, tone = 'vio' }: { value: number; max: number; tone?: 'vio' | 'warn' | 'bad' | 'ok' }) {
  const w = max > 0 ? Math.min(100, Math.round((value * 100) / max)) : 0;
  const bg = { vio: 'bg-gradient-to-r from-violet to-violet-hi', warn: 'bg-warn', bad: 'bg-bad', ok: 'bg-ok' }[tone];
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className={`h-full rounded-full ${bg}`} style={{ width: `${w}%` }} />
    </div>
  );
}

export function Stat({ label, value, sub, children, tone }: { label: string; value: ReactNode; sub?: ReactNode; children?: ReactNode; tone?: 'warn' | 'ok' }) {
  return (
    <div className="card min-w-0 px-4 py-3.5">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num mt-1 truncate text-2xl font-semibold ${tone === 'warn' ? 'text-warn' : tone === 'ok' ? 'text-ok' : ''}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))]">{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted">{children}</p>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full border border-line bg-surface p-[3px]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className="cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium text-muted aria-pressed:bg-surface-2 aria-pressed:text-ink"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(520px,calc(100%-32px))] rounded-2xl border border-line-strong bg-surface p-0 text-ink backdrop:bg-[#030108]/75 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="display text-lg">{title}</h2>
            <button onClick={onClose} className="cursor-pointer rounded-full px-2 py-1 text-muted hover:text-ink" aria-label="Cerrar">✕</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full border-collapse text-sm [&_td]:whitespace-nowrap [&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-2.5 [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-line [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-left [&_th]:text-[11px] [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-[.12em] [&_th]:text-faint [&_tr:last-child_td]:border-b-0">
        {children}
      </table>
    </div>
  );
}

export function ListRow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex min-w-0 items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0 [&>*:last-child]:shrink-0 [&>*:last-child]:whitespace-nowrap ${className}`}>{children}</div>;
}
