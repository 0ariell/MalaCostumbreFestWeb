import { SITE_SEED } from '@/config/siteIdentity';
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { api, useSession } from '@/lib/data';
import { useRefs, type Refs } from '@/lib/data/refs';
import { ROLE_LABEL } from '@/lib/domain/permissions';
import { useBackToClose } from '@/lib/hooks/navigation';
import { ErrorBoundary } from '@/lib/monitoring';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Toaster } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/useConfirm';
import { leaveSafely } from '@/lib/door/logout';
import { Star } from '@/components/ui/Star';
import { Icon } from '@/components/ui/Icon';
import { LoadingState } from '@/components/ui/LoadingState';
import { canOpenPanel, featureOk, href, isGuestOnly, menusByRole, NAV, staffTabsFor, tabsFor, visibleFor, type NavItem, type RoleMenu } from './nav';
import { featuresOf } from '@/lib/domain/eventFeatures';
import { RoleMenus } from './RoleMenus';
import { PanelSearch } from './PanelSearch';
import { useSlidingSelection } from './useSlidingSelection';
import '@/styles/tw-app.css';
import '@/styles/panel.css';
import { navigate, usePanelSection } from './router';
import { LoadError, SectionHelp, SectionSkeleton } from './sections/shared';
import { LiveBadge } from './LiveBadge';
import { activeEventId, chooseEvent, hasChosenEvent, markEventChosen, sandboxEventId } from '@/config/supabase';
import { events, isPast, shortDate } from '@/lib/data/supabase/events';
import { STATUS, EVENT_STATUS_KEY } from '@/lib/domain/status';

/** Mientras llegan los datos básicos: el lugar de la fecha queda en blanco (load.ready decide qué se muestra). */
const EMPTY_EVENT = { id: '', name: '', date: '', venue: '', status: 'borrador' } as unknown as Refs['event'];

const HELP: Record<string, string> = {
  '': 'Tu punto de partida en esta fecha: lo que hay que resolver y los accesos directos a lo tuyo.',
  'mi-actividad': 'Cuánto vendiste con tu código, cuánto vas a cobrar y cuánto te falta para el próximo premio.',
  'mis-ventas': 'Cada entrada que se vendió con tu código: quién compró, cuándo y si ya entró.',
  'ventas-equipo': 'Todas las ventas de las públicas de tu equipo, una por una.',
  fechas: 'Elegí con qué fecha trabajar. Todo el panel muestra los datos de la fecha que abras.',
  'nueva-fecha': 'Creá otra fecha en dos pasos: los datos y qué copiamos de otra fecha. Nace en borrador y no aparece en la web hasta que abras la venta.',
  estado: 'Lo que falta para abrir la venta de esta fecha. Cada paso dice por qué importa y dónde se hace.',
  ventas: 'Todas las entradas vendidas: quién vendió, cuándo y cuánto entró.',
  escaneos: 'Cada QR que se leyó en la puerta y en la barra: si pasó, por qué no, de quién es y cuánto saldo tenía.',
  transacciones: 'Todo lo que se cobró en entradas y en barra, y si cada pago ya apareció en Mercado Pago.',
  links: 'Prepará una compra con entradas, mesas o VIP y tu código ya aplicado.',
  equipo: 'Cuánto vendió cada pública de tu equipo y cuántas personas ya entraron.',
  publicas: 'Cuánto vendió cada pública, los objetivos y cuánto cobra.',
  beneficios: 'Regalá por link entradas (también VIP), saldo, productos o descuentos para la barra. Cada link sirve para una sola persona.',
  compradores: 'Buscá compradores y gestioná sus entradas.',
  personas: 'Todas las cuentas creadas en la web: quién compró, quién no, qué tiene cada uno y cuándo visitó por última vez.',
  'editar-web': 'Cambiá textos, fotos y colores de la web de venta. Se guarda solo como borrador: la web cambia cuando tocás Publicar.',
  analiticas: 'Cuánta gente entra a la web, de dónde llega, qué mira, dónde toca y cuántos terminan comprando.',
  entradas: 'Cambiá precios y cantidades disponibles.',
  barra: 'Actualizá los productos y precios de la barra.',
  'control-barra': 'Cada caja con lo que cobró, lo que anuló y si la plata cerró. Las diferencias raras aparecen primero.',
  evento: 'Actualizá los datos generales de la fiesta.',
  usuarios: 'Invitá personas y elegí sus permisos.',
  blacklist: 'Gestioná las personas que no pueden ingresar.',
  auditoria: 'Revisá quién hizo cada cambio y cuándo.',
  operacion: 'Incidentes, recordatorios previos y cierre seguro del evento, en un solo lugar.',
  developer: 'Errores técnicos capturados por la aplicación, con contexto y detalle para resolverlos.',
  pruebas: 'Una copia de la fiesta para probar compras, pagos, puerta y barra sin tocar nada real.',
  avisos: 'Una notificación en tu celular por cada entrada o QR entregado, aunque tengas el panel cerrado.',
  bandeja: 'Mails enviados a entradas@malacostumbrefest.com.ar, visibles solo para los dueños.',
};
/** El inicio del invitado: solo mirar lo que un dueño le prendió. */
const GUEST_SECTION = 'invitado';

/** Cada sección se baja recién cuando hace falta (y las demás, en segundo plano, cuando el celular está libre). */
const LOADERS: Record<string, () => Promise<{ default: ComponentType }>> = {
  '': () => import('./sections/Resumen'), ventas: () => import('./sections/Ventas'), equipo: () => import('./sections/Equipo'),
  publicas: () => import('./sections/Publicas'), beneficios: () => import('./sections/Beneficios'), compradores: () => import('./sections/Compradores'),
  entradas: () => import('./sections/Entradas'), barra: () => import('./sections/Barra'), evento: () => import('./sections/Evento'),
  usuarios: () => import('./sections/Usuarios'), blacklist: () => import('./sections/Blacklist'), auditoria: () => import('./sections/Auditoria'),
  operacion: () => import('./sections/Operacion'),
  celulares: () => import('./sections/Celulares'),
  'control-barra': () => import('./sections/ControlBarra'),
  transacciones: () => import('./sections/Transacciones'),
  escaneos: () => import('./sections/Escaneos'),
  developer: () => import('./sections/Developer'),
  bandeja: () => import('./sections/Bandeja'),
  avisos: () => import('./sections/Avisos'),
  pruebas: () => import('./sections/Pruebas'),
  personas: () => import('./sections/Personas'),
  analiticas: () => import('./sections/Analiticas'),
  'editar-web': () => import('./sections/EditorWeb'),
  estado: () => import('./sections/Estado'), links: () => import('./sections/LinksVenta'),
  fechas: () => import('./sections/Fechas'), 'nueva-fecha': () => import('./sections/NuevaFecha'),
  'mi-actividad': () => import('./sections/MiActividad'),
  'mis-ventas': () => import('./sections/MisVentas'),
  'ventas-equipo': () => import('./sections/VentasEquipo'),
  [GUEST_SECTION]: () => import('./sections/Invitado'),
};
const VIEWS: Record<string, LazyExoticComponent<ComponentType>> = Object.fromEntries(Object.entries(LOADERS).map(([k, load]) => [k, lazy(load)]));
function prefetch(sections: string[]) {
  const run = () => sections.forEach((s) => { void LOADERS[s]?.().catch(() => undefined); });
  if ('requestIdleCallback' in window) (window as any).requestIdleCallback(run, { timeout: 4000 }); else setTimeout(run, 1500);
}

// Varias fechas: si todavía no se eligió fecha en este celular, las fechas se piden apenas carga el código,
// en paralelo con la sesión y los datos (la misma respuesta la usa la pantalla "¿Qué fecha?").
if (typeof window !== 'undefined' && !sandboxEventId && !hasChosenEvent() && location.pathname.startsWith('/panel')) void events.mine();

/** Estado de la fecha, con las mismas palabras en todo el panel. */
const EVENT_STATUS: Record<string, string> = Object.fromEntries(Object.entries(EVENT_STATUS_KEY).map(([k, v]) => [k, STATUS[v].label]));

const THEME_KEY = 'mc-panel-theme';
/** El tema se aplica antes de pintar (script en la página del panel); acá se lee igual para no parpadear. */
function savedTheme(): 'light' | 'dark' {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
}
function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(savedTheme);
  useEffect(() => {
    document.body.classList.toggle('panel-light', theme === 'light');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f8f9fc' : '#060409');
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage disabled */ }
  }, [theme]);
  return [theme, setTheme] as const;
}

/**
 * "¿Qué fecha?" y "Nueva fecha" son pantallas aparte: no hay ninguna fecha abierta todavía, así que no se arma
 * el panel ni se bajan los datos de una fiesta (Nueva fecha sí los usa, para proponer lugar y aforo).
 */
export default function PanelApp({ section: initialSection }: { section: string }) {
  const section = usePanelSection(initialSection);
  if (section === 'fechas' || section === 'nueva-fecha') return <ChooserApp section={section} />;
  return <PanelShell section={section} />;
}

function ChooserApp({ section }: { section: 'fechas' | 'nueva-fecha' }) {
  const session = useSession();
  const [theme, setTheme] = useTheme();
  useEffect(() => { document.title = `${[section === 'fechas' ? 'Fechas' : 'Nueva fecha', 'Panel', SITE_SEED.identity.name].filter(Boolean).join(' · ')}`; }, [section]);
  const item = NAV.find((n) => n.section === section)!;
  const allowed = !session.ready || (!!session.user && visibleFor(item, session.can, session.roles));
  const View = VIEWS[section];
  if (session.ready && (!session.user || !canOpenPanel(session.can))) return <NoAccess section={section} />;
  return (
    <div className="panel-shell fechas-shell min-h-dvh">
      <header className="fechas-bar">
        <a href="/" className="panel-brand display flex items-center gap-2 text-[13px]"><Star size={18} className="text-chrome" />{SITE_SEED.identity.name || 'Panel'}</a>
        <button type="button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-surface-2" aria-label={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'}><Icon name={theme === 'light' ? 'moon' : 'sun'} size={20} /></button>
      </header>
      <main id="contenido" tabIndex={-1} className="outline-none">
        {!allowed ? <div className="fechas"><Card><p className="text-muted">No tenés acceso a esta sección.</p></Card></div>
          : <ErrorBoundary area={`panel/${section}`} resetKey={section}>
            <Suspense fallback={<div className="fechas"><SectionSkeleton /></div>}>
              <View key={section} />
            </Suspense>
          </ErrorBoundary>}
      </main>
      <Toaster />
    </div>
  );
}

function NoAccess({ section }: { section: string }) {
  const session = useSession();
  const user = session.user;
  // Lo más común: se registró con otro mail que el de la invitación, o le cancelaron la invitación.
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <Card className="max-w-sm p-6 text-center">
        <a href="/" className="display mb-4 inline-flex items-center gap-2 text-[13px]"><Star size={12} className="text-chrome" />{SITE_SEED.identity.name || 'Panel'}</a>
        <h1 className="mb-2 text-xl font-bold">{user ? 'Este mail no tiene acceso al panel' : (SITE_SEED.identity.name ? `Panel de ${SITE_SEED.identity.name}` : 'Panel')}</h1>
        {session.error ? <p className="mb-5 text-sm text-muted">{session.error}</p>
          : user ? (
            <div className="mb-5 flex flex-col gap-2 text-sm text-muted">
              <p>Entraste como <b className="break-all text-ink">{user.email}</b>.</p>
              <p>Si te invitaron, ingresá con el mismo mail al que te llegó la invitación. Si es este, pedile a quien te invitó que te la mande de nuevo: puede que la hayan cancelado.</p>
            </div>
          ) : <p className="mb-5 text-sm text-muted">Ingresá con el mail al que te llegó la invitación.</p>}
        <div className="flex flex-col gap-2">
          <LinkButton href={`/login?next=/panel${section ? '/' + section : ''}${user ? '&cambiar=1' : ''}`} variant="primary">{user ? 'Ingresar con otro mail' : 'Ingresar'}</LinkButton>
          <LinkButton href={user ? '/mi-cuenta' : '/'} variant="ghost">{user ? 'Ir a mi cuenta' : 'Volver a la web'}</LinkButton>
        </div>
      </Card>
    </div>
  );
}


/**
 * Shell del panel (docs/historico/08-plan-ux.md §8.3):
 *  - compu: barra lateral con las secciones agrupadas;
 *  - celular: barra superior mínima + barra inferior con 3 accesos del rol y "Más".
 */
function PanelShell({ section }: { section: string }) {
  const session = useSession();
  // Solo los datos básicos de la fecha (plan F5.5): el panel ya no baja "toda la base"; cada sección pide lo suyo.
  // El invitado solo ve su vista (guest_view): de los datos básicos le basta la fecha.
  const refs = useRefs(!session.ready || !session.user || !canOpenPanel(session.can) ? 'off' : isGuestOnly(session.can) ? 'event' : 'full');
  const load = { ready: !!refs.data, error: refs.error, retry: () => { void refs.refetch(); } };
  const event = refs.data?.event ?? EMPTY_EVENT;
  const features = featuresOf(refs.data?.settings);
  const { user, roles } = session;
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState(false);
  const { confirm, dialog } = useConfirm();
  const [theme, setTheme] = useTheme();
  const allowed = NAV.filter((n) => visibleFor(n, session.can, roles)).map((n) => n.section).join(',');
  // Mientras se decide la fecha (ver más abajo) el panel no se dibuja: la selección se ubica cuando aparece.
  const [deciding, setDeciding] = useState(() => !sandboxEventId && !hasChosenEvent());
  const tabsRef = useSlidingSelection<HTMLElement>(`${section}:${allowed}:${session.ready}:${deciding}`);
  // Solo invitado: no tiene secciones para buscar ni fechas para cambiar si lo invitaron a una sola.
  const guestOnly = session.ready && isGuestOnly(session.can);
  const [dateCount, setDateCount] = useState<number | null>(() => events.cached()?.length ?? null);
  useEffect(() => {
    if (!guestOnly) return;
    let gone = false;
    void events.mine().then((r) => { if (!gone && r.ok) setDateCount(r.value.length); });
    return () => { gone = true; };
  }, [guestOnly]);
  const canSwitch = !guestOnly || dateCount == null || dateCount > 1;

  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (!guestOnly && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !e.altKey && !document.querySelector('dialog[open]')) {
        e.preventDefault(); setSearch(true);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [guestOnly]);

  useEffect(() => {
    document.documentElement.classList.add('has-bottom-nav');
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, []);

  // Título de la pestaña y foco al cambiar de sección (lectores de pantalla y teclado).
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const focusContent = () => {
      if (!document.querySelector('.panel-shell dialog[open]')) mainRef.current?.focus({ preventScroll: true });
    };
    const openDialogs = [...document.querySelectorAll<HTMLDialogElement>('.panel-shell dialog[open]')];
    openDialogs.forEach((d) => d.addEventListener('close', focusContent, { once: true }));
    setSearch(false);
    if (!openDialogs.length) focusContent();
    return () => openDialogs.forEach((d) => d.removeEventListener('close', focusContent));
  }, [section]);

  useEffect(() => {
    const label = guestOnly && section === '' ? 'Lo que podés ver' : NAV.find((n) => n.section === section)?.label ?? 'Panel';
    document.title = `${[label, 'Panel', SITE_SEED.identity.name].filter(Boolean).join(' · ')}`;
  }, [section, guestOnly]);

  // Varias fechas: al entrar (todavía no eligió en este celular) se pregunta con qué fecha trabajar, antes de dibujar
  // el panel (así no aparece primero una fecha y después la pregunta). Los dueños siempre ven la pantalla (ahí también
  // crean fechas); el resto, solo si tiene más de una fecha próxima. Con una sola que no es la abierta, se abre esa.
  useEffect(() => {
    if (!deciding || !session.ready) return;
    if (!user) { setDeciding(false); return; }
    let cancelled = false;
    void events.mine().then((r) => {
      if (cancelled) return;
      if (!r.ok) { setDeciding(false); return; }
      const upcoming = r.value.filter((e) => !isPast(e));
      if (upcoming.length > 1 || r.value.some((e) => e.roles.includes('owner'))) { navigate('/panel/fechas', { replace: true }); return; }
      if (upcoming.length === 1 && upcoming[0].id !== activeEventId) { chooseEvent(upcoming[0].id, location.pathname); return; }
      // Sin fechas próximas y la abierta no es suya: la última en la que trabajó.
      if (!upcoming.length && r.value.length && !r.value.some((e) => e.id === activeEventId)) {
        const last = [...r.value].sort((a, b) => b.date.localeCompare(a.date))[0];
        chooseEvent(last.id, location.pathname); return;
      }
      markEventChosen();
      setDeciding(false);
    });
    return () => { cancelled = true; };
  }, [deciding, session.ready, user?.id]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Las secciones permitidas se bajan en segundo plano: el próximo toque es instantáneo.
  useEffect(() => { if (allowed) prefetch(allowed.split(',')); }, [allowed]);

  if (!session.ready || (deciding && user))
    return (
      <LoadingState fullPage label="Abriendo tu panel…" detail="Comprobando tu acceso y las fechas disponibles." />
    );

  if (!user || !canOpenPanel(session.can)) return <NoAccess section={section} />;

  // Lo que la fecha no maneja (barra o puerta del lugar) no aparece ni se puede abrir.
  const allowedItems = NAV.filter((n) => visibleFor(n, session.can, roles) && featureOk(n, features));
  const items = allowedItems.filter((n) => !n.hidden);
  // El buscador también encuentra lo que no está en el menú pero se puede abrir (Cambiar de fecha, Nueva fecha).
  const findable = allowedItems.filter((n) => !n.hidden || n.findable);
  const current = allowedItems.find((n) => n.section === section);
  // Solo invitado: su Inicio es "Lo que podés ver" (no el resumen del equipo).
  const guest = isGuestOnly(session.can);
  const View = current ? VIEWS[guest && section === '' ? GUEST_SECTION : section] : undefined;

  const groups = menusByRole(items, roles, session.can, features);
  const tabs = tabsFor(session.can).map((s) => items.find((i) => i.section === s)).filter((x): x is NavItem => !!x);
  const staffTabs = staffTabsFor(session.can, features);
  const roleLabel = roles.filter((r) => r !== 'cliente').map((r) => (r === 'owner' ? 'Dueño' : ROLE_LABEL[r])).join(', ');
  const eventStatus = EVENT_STATUS[event.status] ?? 'Borrador';
  const logout = async () => { if (user && !(await leaveSafely(user.id, confirm))) return; await api.logout(); location.href = '/login'; };

  // La fecha abierta. "Cambiar" solo si hay otra fecha a la que ir (un invitado a una sola fecha no lo ve).
  const eventCard = (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-sm font-semibold">{load.ready ? event.name : '\u00a0'}</p>
      </div>
      <p className="mt-0.5 flex items-center justify-between gap-2 text-xs text-muted"><span className="truncate">{load.ready ? `${shortDate(event.date)} · ${event.venue}` : 'Cargando la fecha…'}</span>{canSwitch && <span className="panel-event-switch">Cambiar<Icon name="chevron" size={13} /></span>}</p>
      <p className={`mt-2.5 flex items-center gap-2 text-[12.5px] font-semibold ${event.status === 'en_venta' ? 'text-ok-ink' : event.status === 'pausada' || event.status === 'agotado' ? 'text-warn-ink' : 'text-muted'}`}>
        <span className={`size-2 shrink-0 rounded-full ${event.status === 'en_venta' ? 'bg-ok' : event.status === 'pausada' || event.status === 'agotado' ? 'bg-warn' : 'bg-faint'}`} aria-hidden />{eventStatus}
      </p>
    </>
  );
  const mobileEvent = <span className="truncate">{load.ready ? <>{shortDate(event.date)}<span className="text-muted"> · {event.venue}</span></> : <span className="text-muted">{SITE_SEED.identity.name || 'Elegir fecha'}</span>}</span>;

  return (
    <div className="panel-shell min-h-dvh lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
    <a
  href="#contenido"
  className="fixed -top-20 left-4 z-50 rounded-lg bg-chrome px-4 py-2 text-on-chrome focus:top-4"
>
  Ir al contenido
</a>
      {/* Compu: barra lateral */}
      <aside className="panel-sidebar hidden border-r border-line bg-bg lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="px-5 py-5">
          <a href="/" className="panel-brand display flex items-center gap-2 text-[13px]"><Star size={21} className="text-chrome" />{SITE_SEED.identity.name || 'Panel'}</a>
          {canSwitch
            ? <a href="/panel/fechas" className="panel-event mt-4 block rounded-[var(--radius-box)] border border-line bg-surface px-3.5 py-3" aria-label={`Fecha abierta: ${event.name}, ${shortDate(event.date)}, ${event.venue}. Cambiar de fecha`}>{eventCard}</a>
            : <div className="panel-event mt-4 block rounded-[var(--radius-box)] border border-line bg-surface px-3.5 py-3">{eventCard}</div>}
        </div>
        <nav aria-label="Panel" className="flex-1 px-3 pb-4">
          <RoleMenus groups={groups} section={section} />
        </nav>
        <div className="panel-sidebar-footer border-t border-line px-5 py-4 text-sm">
          <button type="button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'} title={theme === 'light' ? 'Modo oscuro' : 'Modo claro'} className="mb-4 flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong px-3 py-2 text-sm font-medium text-ink hover:bg-surface-2"><Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} /> {theme === 'light' ? 'Modo oscuro' : 'Modo claro'}</button>
          <div className="panel-profile"><span className="panel-avatar" aria-hidden>{user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}</span><div className="min-w-0"><p className="truncate font-medium">{user.name}</p><p className="truncate text-xs text-muted">{roleLabel}</p></div></div>
          <div className="mt-3 flex flex-wrap gap-2 text-muted">
            <a className="inline-flex min-h-11 items-center rounded-[var(--radius-ctl)] border border-line-strong px-3 hover:bg-surface-2 hover:text-ink" href="/mi-cuenta">Mis entradas</a>
            <button className="min-h-11 cursor-pointer rounded-[var(--radius-ctl)] border border-line-strong px-3 hover:bg-surface-2 hover:text-ink" onClick={logout}>Salir</button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="panel-workbar hidden lg:flex">
          <div className="panel-breadcrumb"><span>{guest ? 'Panel' : 'Panel del equipo'}</span><Icon name="chevron" size={14} /><strong>{guest && section === '' ? 'Lo que podés ver' : current?.label ?? 'Panel'}</strong></div>
          {!guest && <button type="button" className="panel-search-trigger" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}><Icon name="search" size={17} /><span>Buscar sección</span><kbd aria-hidden>Ctrl K</kbd></button>}
          {/* El invitado no recibe avisos en vivo (la base no se los da): su pantalla se actualiza sola cada minuto. */}
          {!guest && <LiveBadge />}
          <a href="/" className="panel-web-link">Ver la web <Icon name="chevron" size={14} /></a>
        </div>
        {/* Celular: barra superior mínima */}
        <header className="panel-mobile-header sticky top-[env(safe-area-inset-top,0px)] z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg px-4 lg:hidden">
          <a href="/" aria-label={SITE_SEED.identity.name ? `${SITE_SEED.identity.name}, inicio` : 'Inicio'} className="-ml-3 grid size-11 place-items-center text-chrome"><Star size={16} /></a>
          {canSwitch
            ? <a href="/panel/fechas" className="panel-mobile-event" aria-label={`Fecha abierta: ${shortDate(event.date)}, ${event.venue}. Cambiar de fecha`}>{mobileEvent}<Icon name="chevron" size={14} className="shrink-0 rotate-90" /></a>
            : <span className="panel-mobile-event">{mobileEvent}</span>}
          {!guest && <LiveBadge compact />}
          {!guest && <button type="button" className="panel-icon-button" aria-label="Buscar sección" onClick={() => setSearch(true)}><Icon name="search" size={20} /></button>}
          <button type="button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-surface-2" aria-label={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'} title={theme === 'light' ? 'Modo oscuro' : 'Modo claro'}><Icon name={theme === 'light' ? 'moon' : 'sun'} size={20} /></button>
        </header>

        <main id="contenido" ref={mainRef} tabIndex={-1} className="panel-content mx-auto max-w-[1280px] px-4 pt-6 pb-[calc(96px+env(safe-area-inset-bottom,0px))] outline-none sm:px-8 lg:px-10 lg:pt-10 lg:pb-24 xl:px-12">
          <SectionHelp.Provider value={guest ? undefined : HELP[section]}>
            <div key={section} className="panel-route">
            {/* Regla de los cuatro estados (plan 13 · A.2): sin datos todavía → esqueleto, nunca "0" ni "vacío". */}
            {!View ? <Card><p className="text-muted">No tenés acceso a esta sección.</p></Card>
              : !load.ready ? (load.error ? <LoadError message={load.error} retry={load.retry} /> : <SectionSkeleton />)
              : <ErrorBoundary area={`panel/${section || 'inicio'}`} resetKey={section}><Suspense fallback={<SectionSkeleton label={`Abriendo ${current?.label.toLowerCase() ?? 'esta sección'}…`} />}><View key={section} /></Suspense></ErrorBoundary>}
            </div>
          </SectionHelp.Provider>
        </main>
      </div>

      {/* Celular: barra inferior */}
      <nav ref={tabsRef} aria-label="Panel" style={{ gridTemplateColumns: `repeat(${tabs.length + staffTabs.length + 1}, minmax(0, 1fr))` }} className="panel-bottom-nav fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-bg pb-[env(safe-area-inset-bottom,0px)] lg:hidden">
        <span className="panel-selection" aria-hidden />
        {tabs.map((t) => (
          <a key={t.section} href={href(t.section)} aria-current={t.section === section ? 'page' : undefined} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted aria-[current=page]:text-chrome">
            <Icon name={t.icon ?? 'list'} size={22} />
            <span>{t.short ?? t.label}</span>
          </a>
        ))}
        {staffTabs.map((t) => (
          <a key={t.href} href={t.href} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted">
            <Icon name={t.icon} size={22} />
            <span>{t.short}</span>
          </a>
        ))}
        <button onClick={() => setMore(true)} aria-expanded={more} aria-current={!tabs.some((t) => t.section === section) ? 'page' : undefined} className="flex h-16 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted aria-[current=page]:text-chrome">
          <Icon name="more" size={22} />
          Más
        </button>
      </nav>

      <MoreSheet open={more} onClose={() => setMore(false)} groups={groups} section={section} name={user.name} role={roleLabel} onLogout={logout} />
      {!guest && <PanelSearch open={search} onClose={() => setSearch(false)} items={findable} currentSection={section} />}
      {dialog}
      <Toaster />
    </div>
  );
}

function MoreSheet({ open, onClose, groups, section, name, role, onLogout }: {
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
