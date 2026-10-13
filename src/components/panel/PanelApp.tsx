import { useEffect, useRef, useState, type ComponentType } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { ROLE_LABEL } from '@/lib/domain/permissions';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Toaster } from '@/components/ui/toast';
import { Star } from '@/components/ui/Star';
import { Icon } from '@/components/ui/Icon';
import { href, NAV, tabsFor, type NavItem } from './nav';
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
import Estado from './sections/Estado';
import { SectionHelp } from './sections/shared';
import { FEATURES } from '@/config/features';

const HELP: Record<string, string> = {
  "": "",
  "estado": "Lo que falta para abrir la venta. Cada paso dice por qué importa y dónde se hace.",
  "vender": "Registrá ventas en efectivo y creá entradas.",
  "ventas": "Todas las entradas vendidas: quién vendió, cuándo y cuánto entró.",
  "listas": "Agregá invitados y consultá las personas anotadas.",
  "equipo": "Revisá las ventas y el efectivo de tu equipo.",
  "publicas": "Cuánto vendió cada pública, cuánto efectivo tiene y cuánto cobra.",
  "compradores": "Buscá compradores y gestioná sus entradas.",
  "caja": "Controlá quién tiene el efectivo y confirmá las entregas.",
  "entradas": "Cambiá precios y cantidades disponibles.",
  "comisiones": "Cuánto cobra cada pública u organizador por cada entrada que vende.",
  "barra": "Actualizá los productos y precios de la barra.",
  "evento": "Actualizá los datos generales de la fiesta.",
  "usuarios": "Invitá personas y elegí sus permisos.",
  "blacklist": "Gestioná las personas que no pueden ingresar.",
  "auditoria": "Revisá quién hizo cada cambio y cuándo."
};

const VIEWS: Record<string, ComponentType> = {
  '': Resumen, vender: Vender, ventas: Ventas, listas: Listas, equipo: Equipo, publicas: Publicas,
  compradores: Compradores, caja: Caja, comisiones: Comisiones, entradas: Entradas, barra: Barra,
  evento: Evento, usuarios: Usuarios, blacklist: Blacklist, auditoria: Auditoria, estado: Estado,
};

/** Secciones donde hoy no se puede guardar (hasta la etapa 2 del plan maestro). */
const READ_ONLY = new Set(['entradas', 'comisiones', 'barra', 'evento', 'usuarios', 'blacklist', 'vender', 'listas', 'caja', 'compradores']);

function ReadOnlyNotice() {
  return (
    <div role="note" className="mb-6 flex flex-col gap-1 rounded-[var(--radius-box)] border border-warn/40 bg-warn/8 px-4 py-3 text-[15px] sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span><b className="font-semibold">Solo lectura por ahora.</b> <span className="text-muted">Los cambios todavía no se guardan: falta habilitar la etapa 2 del plan.</span></span>
      <a href="/panel/estado" className="inline-flex min-h-10 shrink-0 items-center font-semibold text-chrome underline">Ver qué falta</a>
    </div>
  );
}

/**
 * Shell del panel (docs/08-plan-ux.md §8.3):
 *  - compu: barra lateral con las secciones agrupadas;
 *  - celular: barra superior mínima + barra inferior con 3 accesos del rol y "Más".
 */
export default function PanelApp({ section }: { section: string }) {
  const session = useSession();
  const event = useDB((db) => db.event);
  const { user, roles } = session;
  const [more, setMore] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    document.documentElement.classList.add('has-bottom-nav');
    try { if (localStorage.getItem('mc-panel-theme') === 'dark') setTheme('dark'); } catch { /* storage disabled */ }
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, []);

  useEffect(() => {
    document.body.classList.toggle('panel-light', theme === 'light');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f8f9fc' : '#060409');
    try { localStorage.setItem('mc-panel-theme', theme); } catch { /* storage disabled */ }
    return () => document.body.classList.remove('panel-light');
  }, [theme]);

  if (!session.ready) return <div className="flex min-h-dvh items-center justify-center p-6" role="status">Verificando tu acceso…</div>;

  if (!user || !session.can('panel.access'))
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <Card className="max-w-sm p-6 text-center">
          <h1 className="mb-2 text-lg font-bold">Panel</h1>
          <p className="mb-5 text-sm text-muted">{session.error || (user ? 'Tu usuario no tiene acceso al panel.' : 'Ingresá con tu cuenta de staff.')}</p>
          <LinkButton href={`/login?next=/panel${section ? '/' + section : ''}`} variant="primary">Ingresar</LinkButton>
        </Card>
      </div>
    );

  const items = NAV.filter((n) => n.perms.some((p) => session.can(p)));
  const current = items.find((n) => n.section === section);
  const View = current ? VIEWS[section] : undefined;
  const groups = [...new Set(items.map((i) => i.group))];
  const tabs = tabsFor(session.can).map((s) => items.find((i) => i.section === s)).filter((x): x is NavItem => !!x);
  const roleLabel = roles.filter((r) => r !== 'cliente').map((r) => ROLE_LABEL[r]).join(', ');
  const logout = async () => { await api.logout(); location.href = '/login'; };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      {/* Compu: barra lateral */}
      <aside className="hidden border-r border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="px-5 py-5">
          <a href="/" className="display flex items-center gap-2 text-[13px]"><Star size={12} className="text-chrome" />Mala Costumbre</a>
          <p className="mt-1.5 text-xs text-muted">Vie 20/11 · {event.venue}</p>
        </div>
        <nav aria-label="Panel" className="flex flex-1 flex-col gap-5 px-3">
          {groups.map((g) => (
            <div key={g} className="flex flex-col gap-0.5">
              {g !== 'Día a día' && <div className="px-3 pb-1 text-xs text-faint">{g}</div>}
              {items.filter((i) => i.group === g).map((i) => (
                <a
                  key={i.section}
                  href={href(i.section)}
                  aria-current={i.section === section ? 'page' : undefined}
                  className="flex min-h-10 items-center gap-2.5 rounded-[var(--radius-ctl)] px-3 py-2 text-[15px] text-muted hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-violet-deep aria-[current=page]:font-medium aria-[current=page]:text-ink"
                >
                  {i.icon ? <Icon name={i.icon} size={17} /> : <span className="w-[17px]" />}
                  {i.label}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-line px-5 py-4 text-sm">
          <button type="button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'} className="mb-4 flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong px-3 py-2 text-sm font-medium text-ink hover:bg-surface-2">
            <Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} /> {theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'}
          </button>
          <p className="truncate font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted">{roleLabel}</p>
          <div className="mt-3 flex gap-4 text-muted">
            {session.can('door.scan') && <a className="hover:text-ink" href="/staff/puerta">Puerta</a>}
            {session.can('bar.charge') && <a className="hover:text-ink" href="/staff/barra">Barra</a>}
            <button className="cursor-pointer hover:text-ink" onClick={logout}>Salir</button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* Celular: barra superior mínima */}
        <header className="sticky top-[env(safe-area-inset-top,0px)] z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg/95 px-4 backdrop-blur-sm lg:hidden">
          <a href="/" aria-label="Mala Costumbre, inicio" className="text-chrome"><Star size={16} /></a>
          <p className="min-w-0 flex-1 truncate font-semibold">{current?.label ?? 'Panel'}</p>
          <button type="button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-surface-2" aria-label={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'} title={theme === 'light' ? 'Modo oscuro' : 'Modo claro'}><Icon name={theme === 'light' ? 'moon' : 'sun'} size={20} /></button>
          <span className="max-w-[28%] truncate text-xs text-muted">{user.name.split(' ')[0]}</span>
        </header>

        <main className="mx-auto max-w-[1180px] px-4 pt-6 pb-[calc(96px+env(safe-area-inset-bottom,0px))] sm:px-8 lg:pt-10 lg:pb-24">
          {!FEATURES.ownerWrites && READ_ONLY.has(section) && <ReadOnlyNotice />}
          <SectionHelp.Provider value={HELP[section]}>
            {View ? <View /> : <Card><p className="text-muted">No tenés acceso a esta sección.</p></Card>}
          </SectionHelp.Provider>
        </main>
      </div>

      {/* Celular: barra inferior */}
      <nav aria-label="Panel" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-sm lg:hidden">
        {tabs.map((t) => (
          <a key={t.section} href={href(t.section)} aria-current={t.section === section ? 'page' : undefined} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted aria-[current=page]:text-chrome">
            <Icon name={t.icon ?? 'list'} size={22} />
            {t.short ?? t.label}
          </a>
        ))}
        <button onClick={() => setMore(true)} aria-expanded={more} aria-current={!tabs.some((t) => t.section === section) ? 'page' : undefined} className="flex h-16 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted aria-[current=page]:text-chrome">
          <Icon name="more" size={22} />
          Más
        </button>
      </nav>

      <MoreSheet open={more} onClose={() => setMore(false)} items={items.filter((i) => !tabs.includes(i))} section={section} name={user.name} role={roleLabel} extra={{ puerta: session.can('door.scan'), barra: session.can('bar.charge') }} onLogout={logout} />
      <Toaster />
    </div>
  );
}

function MoreSheet({ open, onClose, items, section, name, role, extra, onLogout }: {
  open: boolean; onClose: () => void; items: NavItem[]; section: string; name: string; role: string;
  extra: { puerta: boolean; barra: boolean }; onLogout: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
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
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="mt-auto mb-0 w-full max-w-none rounded-t-[12px] border-t border-line-strong bg-surface p-0 text-ink backdrop:bg-black/70 sm:mx-auto sm:max-w-md"
    >
      <div className="max-h-[80dvh] overflow-y-auto px-3 pt-3 pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center justify-between px-3 pb-2">
          <div className="min-w-0">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-xs text-muted">{role}</p>
          </div>
          <button onClick={onClose} className="cursor-pointer rounded-[var(--radius-ctl)] p-2 text-muted hover:bg-surface-2" aria-label="Cerrar"><Icon name="close" /></button>
        </div>
        <nav aria-label="Más secciones" className="border-t border-line pt-2">
          {items.map((i) => (
            <a key={i.section} href={href(i.section)} aria-current={i.section === section ? 'page' : undefined} className={link}>
              {i.label}<Icon name="chevron" size={16} className="text-faint" />
            </a>
          ))}
          {(extra.puerta || extra.barra) && <div className="my-2 border-t border-line" />}
          {extra.puerta && <a href="/staff/puerta" className={link}>App de puerta<Icon name="chevron" size={16} className="text-faint" /></a>}
          {extra.barra && <a href="/staff/barra" className={link}>App de barra<Icon name="chevron" size={16} className="text-faint" /></a>}
          <div className="my-2 border-t border-line" />
          <button onClick={onLogout} className={`${link} w-full cursor-pointer text-muted`}>Salir</button>
        </nav>
      </div>
    </dialog>
  );
}
