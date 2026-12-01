import { Children, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** Tarjeta: agrupa algo que se entiende como una unidad (un formulario, una lista, una cifra). */
export function Card({ children, className = '', as: Tag = 'div', size }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article'; size?: 'lg' }) {
  return <Tag className={`card ${size === 'lg' ? 'card-lg' : 'p-5 sm:p-6'} ${className}`}>{children}</Tag>;
}

/** Título de bloque: oración en negrita, sin mayúsculas. */
export function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="card-heading mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-[17px] font-semibold tracking-tight text-ink [font-stretch:105%]">{children}</h2>
      {right && <div className="text-sm text-muted [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center [&_a:hover]:text-ink">{right}</div>}
    </div>
  );
}

type Tone = 'neutral' | 'vio' | 'ok' | 'bad' | 'warn';
const chip: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-muted',
  vio: 'bg-violet/18 text-violet-hi',
  ok: 'bg-ok/14 text-ok-ink',
  bad: 'bg-bad/14 text-bad-ink',
  warn: 'bg-warn/14 text-warn-ink',
};

/** Chip de estado: fondo suave + texto del color del estado. Se escanea de un vistazo. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`ui-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap ${chip[tone]}`}>{children}</span>;
}

/**
 * Campo de formulario: etiqueta arriba en peso medio (Penzo 2006), ayuda debajo
 * y el error en texto al lado del campo, no solo en color (WCAG 3.3.1). Si hay
 * error, se muestra en lugar de la ayuda. `errorId` se usa en aria-describedby.
 */
export function Field({ label, hint, error, errorId, clear, children, className = '' }: { label: string; hint?: ReactNode; error?: string; errorId?: string; clear?: () => void; children: ReactNode; className?: string }) {
  return (
    <label className={`relative flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink/90 ${className}`}>
      {label}
      {children}
      {clear && <button type="button" className="absolute top-0 right-0 -mt-2.5 cursor-pointer px-1 py-2.5 text-[12px] font-normal text-muted underline decoration-dotted hover:text-ink" onClick={clear}>Vaciar</button>}
      {error ? (
        <span id={errorId} className="flex items-start gap-1.5 text-[13px] font-normal text-bad-ink">
          <span aria-hidden className="mt-px grid size-4 shrink-0 place-items-center rounded-full bg-bad text-[11px] font-bold text-white">!</span>
          {error}
        </span>
      ) : (
        hint && <span className="text-[13px] font-normal text-muted">{hint}</span>
      )}
    </label>
  );
}

/** Estado de conexión o de un proceso: punto + texto, nunca solo color. Es lo que se mira de reojo en la noche. */
export function StatusPill({ tone = 'ok', children }: { tone?: 'ok' | 'warn' | 'bad'; children: ReactNode }) {
  const t = { ok: 'bg-ok/12 text-ok-ink', warn: 'bg-warn/14 text-warn-ink', bad: 'bg-bad/14 text-bad-ink' }[tone];
  const dot = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' }[tone];
  return <span role="status" className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${t}`}><span aria-hidden className={`size-1.5 rounded-full ${dot}`} />{children}</span>;
}

export function Progress({ value, max, tone = 'vio', thick, label }: { value: number; max: number; tone?: 'vio' | 'warn' | 'bad' | 'ok' | 'chrome'; thick?: boolean; label?: string }) {
  const w = max > 0 ? Math.min(100, Math.round((value * 100) / max)) : 0;
  const bg = { vio: 'bg-violet', warn: 'bg-warn', bad: 'bg-bad', ok: 'bg-ok', chrome: 'bg-chrome' }[tone];
  return (
    <div className={`ui-progress ${thick ? 'h-2.5' : 'h-1.5'} overflow-hidden rounded-full bg-line-strong/60`} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={label ?? `${value} de ${max}`}>
      <div className={`h-full rounded-full ${bg}`} style={{ width: `${w}%` }} />
    </div>
  );
}

/**
 * Cifras agrupadas; cada superficie define el tratamiento de sus tarjetas.
 * 2 por fila en el celular (la última sola ocupa todo el ancho); en la compu, todas en una fila.
 */
export function StatGrid({ children }: { children: ReactNode }) {
  // La cantidad de cifras decide el tamaño del número: con cinco en una fila no entra el mismo que con tres.
  const n = Children.toArray(children).filter(Boolean).length;
  return <div data-n={Math.min(n, 6)} className="stat-grid group/stats grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-box)] border border-line bg-line [&>*:last-child:nth-child(odd)]:col-span-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:[&>*]:col-span-1">{children}</div>;
}

/** Celda de cifra: etiqueta, número y una línea de contexto. Si tiene href, se toca entera. */
export function Stat({ label, value, sub, children, tone, href }: { label: string; value: ReactNode; sub?: ReactNode; children?: ReactNode; tone?: 'warn' | 'ok'; href?: string }) {
  // Montos largos ("$1.238.400") no entran a media pantalla del celular con la letra grande: se achica, no se corta.
  const long = typeof value === 'string' && value.length > 8;
  const body = (
    <>
      <div className="stat-label text-[13px] font-medium text-muted">{label}</div>
      <div className={`stat-value num mt-2 truncate ${long ? 'max-sm:!text-[21px]' : ''} text-[26px] leading-none font-bold tracking-tight [font-stretch:110%] sm:text-[32px] group-data-[n=4]/stats:lg:text-[28px] group-data-[n=5]/stats:lg:text-[24px] group-data-[n=6]/stats:lg:text-[22px] ${tone === 'warn' ? 'text-warn-ink' : tone === 'ok' ? 'text-ok-ink' : 'text-ink'}`}>{value}</div>
      {sub && <div className="mt-1 text-[13px] text-muted">{sub}</div>}
      {children && <div className="mt-2.5">{children}</div>}
    </>
  );
  const cls = 'stat-card block min-w-0 bg-surface p-4 sm:px-6 sm:py-5';
  return href ? <a href={href} className={`${cls} transition-colors hover:bg-surface-2`}>{body}</a> : <div className={cls}>{body}</div>;
}

/** Lista de acciones: un bloque con filas separadas por líneas (envolver ActionCard). */
export function ActionList({ children }: { children: ReactNode }) {
  return <div className="action-list flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-box)] border border-line bg-surface">{children}</div>;
}

/** Fila tocable: título + detalle + flecha. Toda la fila es el botón. Lo urgente (warn) lleva el punto de estado. */
export function ActionCard({ href, icon, title, detail, tone, onClick }: { href?: string; icon?: IconName; title: ReactNode; detail?: ReactNode; tone?: 'warn' | 'vio'; onClick?: () => void }) {
  const inner = (
    <>
      {tone === 'warn'
        ? <span className="size-2.5 shrink-0 rounded-full bg-warn" aria-hidden />
        : icon && <Icon name={icon} size={18} className="shrink-0 text-muted" />}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{title}</span>
        {detail && <span className="mt-0.5 block text-sm text-muted">{detail}</span>}
      </span>
      <Icon name="chevron" size={18} className="text-faint" />
    </>
  );
  const cls = 'action-card flex min-h-16 w-full cursor-pointer items-center gap-3.5 bg-surface px-4 py-3.5 text-left transition-colors hover:bg-surface-2';
  return href ? <a href={href} className={cls}>{inner}</a> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

/** Rótulo de bloque (Backstage): chico, en mayúsculas, sin caja alrededor; a la derecha, un link. */
export function SectionLabel({ id, children, right }: { id?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="section-label mb-2.5 flex items-baseline justify-between gap-3">
      <h2 id={id} className="text-[13px] font-semibold tracking-wide text-muted uppercase">{children}</h2>
      {right && <span className="text-sm text-muted [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-ink [&_button]:min-h-9">{right}</span>}
    </div>
  );
}

/** Caja de lista: un bloque con borde y filas adentro (ListRow). */
export function ListBox({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`list-box rounded-[var(--radius-box)] border border-line bg-surface px-4 sm:px-5 ${className}`}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-[15px] text-muted">{children}</p>;
}

/**
 * Estado vacío completo (NN/g): qué pasa, qué va acá y el camino para completarlo.
 * Nunca una pantalla en blanco.
 */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state flex flex-col items-center gap-2 rounded-[var(--radius-box)] border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="text-[17px] font-semibold">{title}</p>
      {children && <p className="max-w-[46ch] text-[15px] text-muted">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Modal: en el celular sube desde abajo (hoja), en la compu queda centrado. */
export function Modal({ open, onClose, title, children, busy = false }: { busy?: boolean; open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Si el navegador la cerró por su cuenta (Escape repetido) pero quien la usa decidió dejarla abierta
  // (por ejemplo, para preguntar si descarta cambios), se vuelve a abrir.
  const [closedByBrowser, setClosedByBrowser] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, closedByBrowser]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape no cierra solo: avisa, y quien la usa decide (así puede pedir confirmación si hay cambios).
      // Mientras guarda (`busy`) no se cierra: si no, quedaría a medias sin aviso.
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); if (!busy) onClose(); } }}
      // Una ventana abierta encima de otra: al cerrarse, React pasa su aviso también a la de atrás. Solo cuenta el propio.
      onClose={(e) => { if (e.target === ref.current) { if (!busy) onClose(); setClosedByBrowser((n) => n + 1); } }}
      onClick={(e) => !busy && e.target === ref.current && onClose()}
      className="ui-modal mt-auto mb-0 w-full max-w-none rounded-t-[20px] border border-line-strong bg-surface p-0 text-ink shadow-[var(--shadow-float)] backdrop:bg-black/70 sm:m-auto sm:w-[min(520px,calc(100%-32px))] sm:rounded-[var(--radius-box)]"
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col gap-4 overflow-y-auto p-5 pb-[calc(20px+env(safe-area-inset-bottom,0px))]">
          <div className="mx-auto -mt-2 h-1 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden />
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="text-lg font-bold">{title}</h2>
            <button type="button" disabled={busy} onClick={onClose} className="ui-modal-close grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label="Cerrar"><Icon name="close" /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="table-wrap -mx-1 overflow-x-auto">
      <table className="w-full border-collapse text-[15px] [&_td]:whitespace-nowrap [&_td]:border-b [&_td]:border-line [&_td]:px-3 [&_td]:py-3 [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-line-strong [&_th]:px-3 [&_th]:py-2.5 [&_th:not(.text-right)]:text-left [&_th]:text-[13px] [&_th]:font-medium [&_th]:text-muted [&_tbody_tr:hover]:bg-surface-2/60 [&_tr:last-child_td]:border-b-0">
        {children}
      </table>
    </div>
  );
}

export function ListRow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex min-h-12 min-w-0 items-center justify-between gap-3 border-b border-line py-3 last:border-b-0 [&>*:last-child]:shrink-0 [&>*:last-child]:whitespace-nowrap ${className}`}>{children}</div>;
}

/** Interruptor encendido/apagado (se guarda al tocarlo). El texto dice el estado, no solo el color. */
export function Switch({ checked, onChange, label, busy, disabled, on = 'Habilitada', off = 'Apagada', size }: { checked: boolean; onChange: (v: boolean) => void; label: string; busy?: boolean; disabled?: boolean; on?: string; off?: string; size?: 'sm' }) {
  const sm = size === 'sm';
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled || busy} onClick={() => onChange(!checked)}
      className={`group inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full font-semibold text-muted disabled:opacity-60 ${busy ? 'disabled:cursor-wait' : 'disabled:cursor-not-allowed'} ${sm ? 'text-[12px]' : 'text-[13px]'}`}>
      <span className={`relative rounded-full transition-colors ${sm ? 'h-5 w-8' : 'h-6 w-10'} ${checked ? 'bg-ok' : 'bg-surface-3 ring-1 ring-line-strong'}`}>
        <span className={`absolute top-0.5 rounded-full bg-white shadow-sm transition-[left] duration-150 ${sm ? 'size-4' : 'size-5'} ${checked ? (sm ? 'left-[14px]' : 'left-[18px]') : 'left-0.5'}`} />
      </span>
      <span className={checked ? 'text-ok-ink' : ''}>{checked ? on : off}</span>
    </button>
  );
}

/**
 * Elegir una opción entre pocas (2 a 4) con botones grandes en vez de una lista desplegable: se ve todo de una
 * y se toca con el pulgar. Por dentro son radios nativos: andan con flechas y lectores de pantalla.
 */
export function Choice<T extends string>({ label, value, options, onChange, hint, name, columns }: {
  label: string; value: T; options: { value: T; label: string; detail?: string }[]; onChange: (v: T) => void; hint?: ReactNode; name: string; columns?: 2 | 3;
}) {
  const cols = columns ?? (options.length === 2 ? 2 : 3);
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-ink/90">{label}</legend>
      <div className={`grid gap-2 ${cols === 2 ? 'grid-cols-2' : 'grid-cols-1 min-[420px]:grid-cols-3'}`}>
        {options.map((o) => (
          <label key={o.value} className="ui-choice">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className="block text-[15px] font-semibold text-ink">{o.label}</span>
            {o.detail && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{o.detail}</span>}
          </label>
        ))}
      </div>
      {hint && <span className="text-[13px] text-muted">{hint}</span>}
    </fieldset>
  );
}

/** Opción sí/no dentro de un formulario: toda la fila se toca, con explicación debajo del título. */
export function ToggleRow({ label, detail, checked, onChange, disabled }: { label: string; detail?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="ui-toggle-row">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        {detail && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{detail}</span>}
      </span>
      <input type="checkbox" role="switch" className="ui-toggle" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Número entero chico (personas, máximo por compra, cupo): botones − y + grandes a los costados del campo. */
export function Stepper({ id, value, onChange, min = 0, max = 99999, disabled, label }: { id?: string; value: number; onChange: (v: number) => void; min?: number; max?: number; disabled?: boolean; label: string }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n) || min)));
  return (
    <div className="flex items-stretch gap-1.5">
      <button type="button" aria-label={`Restar uno a ${label}`} disabled={disabled || value <= min} onClick={() => set(value - 1)} className="ui-step">−</button>
      <input id={id} className="input num min-w-0 flex-1 text-center" inputMode="numeric" pattern="[0-9]*" value={Number.isFinite(value) ? value : ''} disabled={disabled}
        onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); onChange(e.target.value === '' ? min : Math.min(max, n)); }}
        onBlur={() => set(value)} onFocus={(e) => e.target.select()} />
      <button type="button" aria-label={`Sumar uno a ${label}`} disabled={disabled || value >= max} onClick={() => set(value + 1)} className="ui-step">+</button>
    </div>
  );
}
