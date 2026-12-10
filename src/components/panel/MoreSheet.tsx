import { useEffect, useRef } from 'react';
import { useBackToClose } from '@/lib/hooks/navigation';
import { Icon } from '@/components/ui/Icon';
import type { RoleMenu } from './nav';
import { RoleMenus } from './RoleMenus';

export function MoreSheet({ open, onClose, groups, section, name, role, onLogout }: {
  open: boolean; onClose: () => void; groups: RoleMenu[]; section: string; name: string; role: string;
  onLogout: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useBackToClose(open, onClose);
  // Al elegir una sección, la hoja se cierra (la navegación la hace el router del panel).
  useEffect(() => { if (open) onClose(); }, [section]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const link = 'flex items-center justify-between rounded-[var(--radius-ctl)] px-3 py-3 text-base hover:bg-surface-2 aria-[current=page]:text-chrome';
  return (
    <dialog
      ref={ref}
      aria-label="Menú"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="panel-more-sheet mt-auto mb-0 w-full max-w-none rounded-t-[12px] border-t border-line-strong bg-surface p-0 text-ink backdrop:bg-black/70 sm:mx-auto sm:max-w-md"
    >
      <div className="max-h-[80dvh] overflow-y-auto px-3 pt-3 pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center justify-between px-3 pb-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-ctl)] bg-chrome text-sm font-bold text-on-chrome">{name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
            <span className="min-w-0">
              <p className="truncate font-semibold">{name}</p>
              <p className="truncate text-xs text-muted">{role}</p>
            </span>
          </div>
          <button onClick={onClose} className="cursor-pointer rounded-[var(--radius-ctl)] p-2 text-muted hover:bg-surface-2" aria-label="Cerrar"><Icon name="close" /></button>
        </div>
        <nav aria-label="Más secciones" className="border-t border-line pt-2">
          <RoleMenus groups={groups} section={section} mobile />
          <div className="my-2 border-t border-line" />
          <a href="/mi-cuenta" className={link}><span className="flex items-center gap-3"><Icon name="qr" size={18} className="text-muted" />Mis entradas</span><Icon name="chevron" size={16} className="text-faint" /></a>
          <a href="/" className={link}><span className="flex items-center gap-3"><Icon name="globe" size={18} className="text-muted" />Ver la web</span><Icon name="chevron" size={16} className="text-faint" /></a>
          <button onClick={onLogout} className={`${link} w-full cursor-pointer text-muted`}>Salir</button>
        </nav>
      </div>
    </dialog>
  );
}
