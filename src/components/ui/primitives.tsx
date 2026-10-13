import { useEffect, useRef, type ReactNode } from 'react';

/** Contenedor para agrupar un formulario o una tabla. No usar como estructura de página. */
export function Card({ children, className = '', as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article' }) {
  return <Tag className={`card p-4 sm:p-5 ${className}`}>{children}</Tag>;
}

/** Título de un bloque: oración en negrita, sin mayúsculas ni espaciado de "eyebrow". */
export function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-[15px] font-semibold text-ink">{children}</h2>
      {right && <div className="text-sm text-muted">{right}</div>}
    </div>
  );
}

type Tone = 'neutral' | 'vio' | 'ok' | 'bad' | 'warn';
const dot: Record<Tone, string> = { neutral: 'bg-faint', vio: 'bg-violet', ok: 'bg-ok', bad: 'bg-bad', warn: 'bg-warn' };
const text: Record<Tone, string> = { neutral: 'text-muted', vio: 'text-violet-hi', ok: 'text-[#86efac]', bad: 'text-[#fca5a5]', warn: 'text-[#fcd38a]' };

/** Estado: un punto de color y texto. Sin cápsula con borde. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium ${text[tone]}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${dot[tone]}`} aria-hidden />
      {children}
    </span>
  );
}

/** Etiqueta neutra rectangular (tipo de entrada, tanda). */
export function Tag({ children, active }: { children: ReactNode; active?: boolean }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-[3px] border px-1.5 py-px text-xs ${active ? 'border-chrome/70 text-ink' : 'border-line-strong text-muted'}`}>
      {children}
    </span>
  );
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-[13px] font-medium text-muted ${className}`}>
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-faint">{hint}</span>}
    </label>
  );
}

export function Progress({ value, max, tone = 'vio' }: { value: number; max: number; tone?: 'vio' | 'warn' | 'bad' | 'ok' }) {
  const w = max > 0 ? Math.min(100, Math.round((value * 100) / max)) : 0;
  const bg = { vio: 'bg-violet', warn: 'bg-warn', bad: 'bg-bad', ok: 'bg-ok' }[tone];
  return (
    <div className="h-1.5 overflow-hidden rounded-[1px] bg-surface-3" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className={`h-full ${bg}`} style={{ width: `${w}%` }} />
    </div>
  );
}

/**
 * Banda de cifras: los números clave en una sola franja con divisores,
 * no en cajas sueltas con sombra.
 */
export function StatGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid border-y border-line [grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))] [&>*]:border-line max-sm:[&>*+*]:border-t sm:[&>*+*]:border-l">
      {children}
    </div>
  );
}

export function Stat({ label, value, sub, children, tone }: { label: string; value: ReactNode; sub?: ReactNode; children?: ReactNode; tone?: 'warn' | 'ok' }) {
  return (
    <div className="min-w-0 px-0 py-3.5 sm:px-4 sm:first:pl-0">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`num mt-1 truncate text-[26px] leading-tight font-semibold [font-stretch:112%] ${tone === 'warn' ? 'text-warn' : tone === 'ok' ? 'text-[#86efac]' : 'text-ink'}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted">{children}</p>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-[var(--radius-ctl)] border border-line-strong">
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`cursor-pointer whitespace-nowrap px-3.5 py-1.5 text-sm font-medium text-muted hover:text-ink aria-pressed:bg-chrome aria-pressed:text-[#120a1f] ${i ? 'border-l border-line-strong' : ''}`}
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
      className="m-auto w-[min(520px,calc(100%-32px))] rounded-[var(--radius-box)] border border-line-strong bg-surface p-0 text-ink shadow-[var(--shadow-float)] backdrop:bg-[#030106]/80"
    >
      {open && (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button onClick={onClose} className="cursor-pointer rounded-[var(--radius-ctl)] px-2 py-1 text-sm text-muted hover:bg-surface-2 hover:text-ink">Cerrar</button>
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
      <table className="w-full border-collapse text-sm [&_td]:whitespace-nowrap [&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-2.5 [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-line-strong [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-faint [&_tbody_tr:hover]:bg-surface-2/60 [&_tr:last-child_td]:border-b-0">
        {children}
      </table>
    </div>
  );
}

export function ListRow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex min-w-0 items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0 [&>*:last-child]:shrink-0 [&>*:last-child]:whitespace-nowrap ${className}`}>{children}</div>;
}
