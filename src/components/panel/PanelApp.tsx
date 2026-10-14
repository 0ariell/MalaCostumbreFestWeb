import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { api, useDB, useLoadState, useSession } from '@/lib/data';
import { ROLE_LABEL } from '@/lib/domain/permissions';
import { useBackToClose } from '@/lib/hooks/navigation';
import { ErrorBoundary } from '@/lib/monitoring';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Toaster } from '@/components/ui/toast';
import { Star } from '@/components/ui/Star';
import { Icon } from '@/components/ui/Icon';
import { href, NAV, tabsFor, type NavItem } from './nav';
import { usePanelSection } from './router';
import { LoadError, SectionHelp, SectionSkeleton } from './sections/shared';

const HELP: Record<string, string> = {
  beneficios: 'Regalá por link entradas (también VIP), saldo, productos o descuentos para la barra. Cada link sirve para una sola persona.',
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

/** Cada sección se baja recién cuando hace falta (y las demás, en segundo plano, cuando el celular está libre). */
const LOADERS: Record<string, () => Promise<{ default: ComponentType }>> = {
  '': () => import('./sections/Resumen'), vender: () => import('./sections/Vender'), ventas: () => import('./sections/Ventas'),
  listas: () => import('./sections/Listas'), equipo: () => import('./sections/Equipo'), publicas: () => import('./sections/Publicas'), beneficios: () => import('./sections/Beneficios'),
  compradores: () => import('./sections/Compradores'), caja: () => import('./sections/Caja'), comisiones: () => import('./sections/Comisiones'),
  entradas: () => import('./sections/Entradas'), barra: () => import('./sections/Barra'), evento: () => import('./sections/Evento'),
  usuarios: () => import('./sections/Usuarios'), blacklist: () => import('./sections/Blacklist'), auditoria: () => import('./sections/Auditoria'),
  estado: () => import('./sections/Estado'),
};
const VIEWS: Record<string, LazyExoticComponent<ComponentType>> = Object.fromEntries(Object.entries(LOADERS).map(([k, load]) => [k, lazy(load)]));
function prefetch(sections: string[]) {
  const run = () => sections.forEach((s) => { void LOADERS[s]?.().catch(() => undefined); });
  if ('requestIdleCallback' in window) (window as any).requestIdleCallback(run, { timeout: 4000 }); else setTimeout(run, 1500);
}

const THEME_KEY = 'mc-panel-theme';
/** El tema se aplica antes de pintar (script en la página del panel); acá se lee igual para no parpadear. */
function savedTheme(): 'light' | 'dark' {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}


/** Secciones donde hoy no se puede guardar (hasta la etapa 2 del plan maestro). */
const READ_ONLY = new Set<string>();

function ReadOnlyNotice() {
  return (
    <div role="note" className="mb-6 flex flex-col gap-1 rounded-[var(--radius-box)] border border-warn/40 bg-warn/8 px-4 py-3 text-[15px] sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span><b className="font-semibold">Solo lectura por ahora.</b> <span className="text-muted">Esta sección se habilita en una etapa siguiente del plan (invitar al equipo o abrir la venta).</span></span>
      <a href="/panel/estado" className="inline-flex min-h-10 shrink-0 items-center font-semibold text-chrome underline">Ver qué falta</a>
    </div>
  );
}

/**
 * Shell del panel (docs/08-plan-ux.md §8.3):
 *  - compu: barra lateral con las secciones agrupadas;
 *  - celular: barra superior mínima + barra inferior con 3 accesos del rol y "Más".
 */
export default function PanelApp({ section: initialSection }: { section: string }) {
  const section = usePanelSection(initialSection);
  const session = useSession();
  const load = useLoadState();
  const event = useDB((db) => db.event);
  const { user, roles } = session;
  const [more, setMore] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(savedTheme);
  const allowed = NAV.filter((n) => n.perms.some((p) => session.can(p))).map((n) => n.section).join(',');

  useEffect(() => {
    document.documentElement.classList.add('has-bottom-nav');
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, []);

  useEffect(() => {
    document.body.classList.toggle('panel-light', theme === 'light');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f8f9fc' : '#060409');
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage disabled */ }
  }, [theme]);

  // Título de la pestaña y foco al cambiar de sección (lectores de pantalla y teclado).
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const label = NAV.find((n) => n.section === section)?.label ?? 'Panel';
    document.title = `${label} · Panel · Mala Costumbre`;
    if (first.current) { first.current = false; return; }
    mainRef.current?.focus({ preventScroll: true });
  }, [section]);

  // Las secciones permitidas se bajan en segundo plano: el próximo toque es instantáneo.
  useEffect(() => { if (allowed) prefetch(allowed.split(',')); }, [allowed]);

  if (!session.ready)
    return (
      <div className="mx-auto max-w-[1180px] px-4 pt-20 sm:px-8 lg:pt-10" role="status">
        <span className="sr-only">Verificando tu acceso…</span>
        <SectionSkeleton />
      </div>
    );

  if (!user || !session.can('panel.access'))
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <Card className="max-w-sm p-6 text-center">
          <a href="/" className="display mb-4 inline-flex items-center gap-2 text-[13px]"><Star size={12} className="text-chrome" />Mala Costumbre</a>
          <h1 className="mb-2 text-xl font-bold">Panel del equipo</h1>
          <p className="mb-5 text-sm text-muted">{session.error || (user ? 'Tu usuario no tiene acceso al panel. Si sos del equipo, pedile a un dueño que te invite con este mail.' : 'Ingresá con el mail con el que te invitaron.')}</p>
          <div className="flex flex-col gap-2">
            <LinkButton href={`/login?next=/panel${section ? '/' + section : ''}${user ? '&cambiar=1' : ''}`} variant="primary">{user ? 'Ingresar con otra cuenta' : 'Ingresar'}</LinkButton>
            <LinkButton href="/" variant="ghost">Volver a la web</LinkButton>
          </div>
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
                  <Icon name={i.icon} size={17} />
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

        <main id="contenido" ref={mainRef} tabIndex={-1} className="mx-auto max-w-[1180px] px-4 pt-6 pb-[calc(96px+env(safe-area-inset-bottom,0px))] outline-none sm:px-8 lg:pt-10 lg:pb-24">
          {READ_ONLY.has(section) && <ReadOnlyNotice />}
          <SectionHelp.Provider value={HELP[section]}>
            {/* Regla de los cuatro estados (plan 13 · A.2): sin datos todavía → esqueleto, nunca "0" ni "vacío". */}
            {!View ? <Card><p className="text-muted">No tenés acceso a esta sección.</p></Card>
              : !load.ready ? (load.error ? <LoadError message={load.error} retry={load.retry} /> : <SectionSkeleton />)
              : <ErrorBoundary area={`panel/${section || 'inicio'}`} resetKey={section}><Suspense fallback={<SectionSkeleton />}><View key={section} /></Suspense></ErrorBoundary>}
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
              <span className="flex items-center gap-3"><Icon name={i.icon} size={18} className="text-muted" />{i.label}</span><Icon name="chevron" size={16} className="text-faint" />
            </a>
          ))}
          {(extra.puerta || extra.barra) && <div className="my-2 border-t border-line" />}
          {extra.puerta && <a href="/staff/puerta" className={link}>
            <span className="flex items-center gap-3"><Icon name="scan" size={18} className="text-muted" />App de puerta</span><Icon name="chevron" size={16} className="text-faint" /></a>}
          {extra.barra && <a href="/staff/barra" className={link}>
            <span className="flex items-center gap-3"><Icon name="glass" size={18} className="text-muted" />App de barra</span><Icon name="chevron" size={16} className="text-faint" /></a>}
          <div className="my-2 border-t border-line" />
          <a href="/mi-cuenta" className={link}><span className="flex items-center gap-3"><Icon name="ticket" size={18} className="text-muted" />Mis entradas</span><Icon name="chevron" size={16} className="text-faint" /></a>
          <a href="/" className={link}><span className="flex items-center gap-3"><Icon name="home" size={18} className="text-muted" />Ver la web</span><Icon name="chevron" size={16} className="text-faint" /></a>
          <button onClick={onLogout} className={`${link} w-full cursor-pointer text-muted`}>Salir</button>
        </nav>
      </div>
    </dialog>
  );
}
