import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';

export interface MenuItem {
  key: string;
  label: string;
  icon: IconName;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/**
 * Menú "⋯": lo secundario de una entrada o de la pantalla, sin ocupar lugar.
 * Se cierra al tocar afuera, con Escape (el foco vuelve al botón) o al elegir. Flechas, Inicio y Fin recorren las opciones.
 * Si abajo no entra (una fila al final, la barra de selección), se abre hacia arriba.
 */
export function Menu({ label, items, variant = 'icon', text }: { label: string; items: MenuItem[]; variant?: 'icon' | 'button'; text?: string }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    // Lo que mide la lista aproximadamente: 56 px por opción. La barra de abajo del celular ocupa unos 96 px.
    setUp(window.innerHeight - r.bottom < Math.min(items.length * 60 + 24, 420) + 96 && r.top > window.innerHeight - r.bottom);
  }, [open, items.length]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc, true);
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const list = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'Tab') setOpen(false);
  }
  if (!items.length) return null;
  return (
    <div ref={ref} className="mc-menu">
      <button ref={btn} type="button" className={variant === 'icon' ? 'mc-menu-btn' : 'mc-menu-btn mc-menu-btn-text'} aria-haspopup="menu" aria-expanded={open} aria-label={variant === 'icon' ? label : undefined} onClick={() => setOpen((v) => !v)}>
        <Icon name="more" size={20} />{variant === 'button' && <span>{text}</span>}
      </button>
      {open && (
        <div role="menu" aria-label={label} className="mc-menu-list" data-up={up || undefined} onKeyDown={keys}>
          {items.map((it) => (
            // Deshabilitada con aria-disabled (no disabled): se puede recorrer con el teclado y leer por qué no se puede.
            <button key={it.key} type="button" role="menuitem" aria-disabled={it.disabled || undefined} data-danger={it.danger || undefined}
              // El foco vuelve al botón antes de abrir una hoja: al cerrarla, el navegador lo devuelve ahí.
              onClick={() => { if (it.disabled) return; setOpen(false); btn.current?.focus(); it.onSelect(); }}>
              <Icon name={it.icon} size={18} />
              <span className="min-w-0">
                <span className="block font-semibold">{it.label}</span>
                {it.hint && <span className="block text-[13px] font-normal text-muted">{it.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
