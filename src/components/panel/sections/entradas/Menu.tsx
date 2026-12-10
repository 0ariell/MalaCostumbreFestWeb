import { Icon, type IconName } from '@/components/ui/Icon';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/shadcn/dropdown-menu';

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
 * Desde el 10/12/2026 usa el menú de shadcn/ui (Radix, decisión 018): se cierra al tocar afuera, con Escape o al elegir,
 * el foco vuelve al botón, las flechas, Inicio, Fin y la letra inicial recorren las opciones, y si abajo no entra (una
 * fila al final, la barra de selección) se abre hacia arriba solo. Una opción deshabilitada se recorre y se lee (dice por qué), pero no se elige.
 */
export function Menu({ label, items, variant = 'icon', text }: { label: string; items: MenuItem[]; variant?: 'icon' | 'button'; text?: string }) {
  if (!items.length) return null;
  return (
    <div className="mc-menu">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger className={variant === 'icon' ? 'mc-menu-btn' : 'mc-menu-btn mc-menu-btn-text'} aria-label={variant === 'icon' ? label : undefined}>
          <Icon name="more" size={20} />{variant === 'button' && <span>{text}</span>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label={label}>
          {items.map((it) => (
            // Deshabilitada con aria-disabled (no `disabled`): se puede recorrer con el teclado y leer por qué no se puede.
            <DropdownMenuItem key={it.key} variant={it.danger && !it.disabled ? 'danger' : 'default'} aria-disabled={it.disabled || undefined}
              // La hoja que abre una opción se abre después de que el menú devuelve el foco al botón: al cerrarla, vuelve ahí.
              onSelect={(e) => { if (it.disabled) { e.preventDefault(); return; } window.setTimeout(it.onSelect, 0); }}>
              <Icon name={it.icon} size={18} />
              <span className="min-w-0">
                <span className="block font-semibold">{it.label}</span>
                {it.hint && <span className="block text-[13px] font-normal text-muted">{it.hint}</span>}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
