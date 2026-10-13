import { useState } from 'react';
import { api, isDemo, useSession } from '@/lib/data';
import { DEMO_USERS } from '@/lib/data/mock/seed';
import { ROLE_LABEL } from '@/lib/domain/permissions';

/**
 * Botón flotante del modo demo: cambia de usuario/rol con un toque y reinicia los datos.
 * Solo existe con PUBLIC_DATA_SOURCE=mock. En producción no se renderiza.
 */
const SHORTCUTS = [
  { id: DEMO_USERS.owner, label: 'Owner', go: '/panel' },
  { id: DEMO_USERS.tomi, label: 'Organizador (Tomi)', go: '/panel' },
  { id: DEMO_USERS.juani, label: 'Pública (Juani)', go: '/panel' },
  { id: DEMO_USERS.puerta, label: 'Puerta', go: '/staff/puerta' },
  { id: DEMO_USERS.barra, label: 'Barra', go: '/staff/barra' },
  { id: DEMO_USERS.martina, label: 'Cliente (Martina)', go: '/mi-cuenta' },
];

export default function DemoBar() {
  const [open, setOpen] = useState(false);
  const { user, roles } = useSession();
  if (!isDemo) return null;

  async function as(id: string, go: string) {
    await api.loginAsDemo(id);
    location.href = go;
  }

  return (
    <div className="fixed right-3 bottom-[calc(12px+var(--bottom-nav)+env(safe-area-inset-bottom,0px))] z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="card w-[min(300px,calc(100vw-24px))] p-3 shadow-[var(--shadow-float)]">
          <p className="mb-1 text-sm font-semibold">Modo demo</p>
          <p className="mb-3 text-xs text-muted">
            {user ? <>Estás como <b className="text-ink">{user.name}</b> · {roles.map((r) => ROLE_LABEL[r]).join(', ')}</> : 'No iniciaste sesión.'}
          </p>
          <div className="grid gap-1.5">
            {SHORTCUTS.map((s) => (
              <button key={s.id} onClick={() => as(s.id, s.go)} className="cursor-pointer rounded-[var(--radius-ctl)] border border-line px-3 py-2 text-left text-sm hover:border-chrome/60 hover:bg-surface-2">
                Entrar como {s.label}
              </button>
            ))}
            <a href="/" className="rounded-[var(--radius-ctl)] px-3 py-2 text-sm text-chrome hover:bg-surface-2">Ir a la web pública</a>
            <a href="/demo" className="rounded-[var(--radius-ctl)] px-3 py-2 text-sm text-chrome hover:bg-surface-2">Guía del prototipo</a>
            <button
              onClick={async () => { await api.resetDemo(); location.reload(); }}
              className="cursor-pointer rounded-[var(--radius-ctl)] px-3 py-2 text-left text-sm text-muted hover:bg-surface-2"
            >
              Reiniciar datos de ejemplo
            </button>
          </div>
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="cursor-pointer rounded-[var(--radius-ctl)] border border-line-strong bg-surface-2/90 px-2.5 py-1.5 text-xs font-semibold text-muted shadow-[var(--shadow-float)] backdrop-blur-sm hover:border-chrome/60 hover:text-ink"
      >
        {open ? 'Cerrar' : 'Demo'}
      </button>
    </div>
  );
}
