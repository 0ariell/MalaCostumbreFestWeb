import type { ComponentType } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { ROLE_LABEL } from '@/lib/domain/permissions';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Toaster } from '@/components/ui/toast';
import { Star } from '@/components/ui/Star';
import { href, NAV } from './nav';
import Resumen from './sections/Resumen';
import Vender from './sections/Vender';
import Ventas from './sections/Ventas';
import Listas from './sections/Listas';
import Equipo from './sections/Equipo';
import Publicas from './sections/Publicas';
import Compradores from './sections/Compradores';
import Caja from './sections/Caja';
import Comisiones from './sections/Comisiones';
import Entradas from './sections/Entradas';
import Barra from './sections/Barra';
import Evento from './sections/Evento';
import Usuarios from './sections/Usuarios';
import Blacklist from './sections/Blacklist';
import Auditoria from './sections/Auditoria';

const VIEWS: Record<string, ComponentType> = {
  '': Resumen, vender: Vender, ventas: Ventas, listas: Listas, equipo: Equipo, publicas: Publicas,
  compradores: Compradores, caja: Caja, comisiones: Comisiones, entradas: Entradas, barra: Barra,
  evento: Evento, usuarios: Usuarios, blacklist: Blacklist, auditoria: Auditoria,
};

export default function PanelApp({ section }: { section: string }) {
  const session = useSession();
  const event = useDB((db) => db.event);
  const { user, roles } = session;

  if (!user || !session.can('panel.access'))
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <Card className="max-w-sm p-6 text-center">
          <h1 className="mb-2 text-lg font-bold">Panel</h1>
          <p className="mb-5 text-sm text-muted">{user ? 'Tu usuario no tiene acceso al panel.' : 'Ingresá con tu cuenta de staff.'}</p>
          <LinkButton href={`/login?next=/panel${section ? '/' + section : ''}`} variant="primary">Ingresar</LinkButton>
        </Card>
      </div>
    );

  const items = NAV.filter((n) => n.perms.some((p) => session.can(p)));
  const current = items.find((n) => n.section === section);
  const View = current ? VIEWS[section] : undefined;
  const groups = [...new Set(items.map((i) => i.group))];

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 px-4 py-4 lg:block lg:px-5 lg:py-5">
          <a href="/" className="display flex items-center gap-2 text-[13px]"><Star size={12} className="text-chrome" />Mala Costumbre</a>
          <div className="text-xs text-muted lg:mt-1.5">Vie 20/11 · {event.venue} · {event.capacity} personas</div>
        </div>
        <nav aria-label="Panel" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:gap-4 lg:overflow-visible lg:pb-6">
          {groups.map((g) => (
            <div key={g} className="flex gap-1 lg:flex-col">
              <div className="hidden px-3 pb-1 text-xs text-faint lg:block">{g}</div>
              {items.filter((i) => i.group === g).map((i) => (
                <a
                  key={i.section}
                  href={href(i.section)}
                  aria-current={i.section === section ? 'page' : undefined}
                  className="rounded-[var(--radius-ctl)] px-3 py-1.5 text-[15px] whitespace-nowrap text-muted hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-violet-deep aria-[current=page]:font-medium aria-[current=page]:text-ink"
                >
                  {i.label}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div className="min-w-0">
        <header className="flex h-14 flex-wrap items-center justify-between gap-3 border-b border-line px-4 sm:px-8">
          <div className="text-sm">
            <b>{user.name}</b> <span className="text-muted">· {roles.filter((r) => r !== 'cliente').map((r) => ROLE_LABEL[r]).join(', ')}</span>
          </div>
          <div className="flex items-center gap-5 text-sm">
            {session.can('door.scan') && <a className="text-muted hover:text-ink" href="/staff/puerta">Puerta</a>}
            {session.can('bar.charge') && <a className="text-muted hover:text-ink" href="/staff/barra">Barra</a>}
            <button className="cursor-pointer text-muted hover:text-ink" onClick={async () => { await api.logout(); location.href = '/login'; }}>Salir</button>
          </div>
        </header>
        <main className="mx-auto max-w-[1200px] px-4 pt-8 pb-24 sm:px-8">
          {View ? <View /> : <Card><p className="text-muted">No tenés acceso a esta sección.</p></Card>}
        </main>
      </div>
      <Toaster />
    </div>
  );
}
