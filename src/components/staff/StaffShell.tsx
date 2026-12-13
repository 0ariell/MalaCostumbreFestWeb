import { useEffect, useState, type ReactNode } from 'react';
import { activeEventId, chooseEvent, sandboxEventId } from '@/config/supabase';
import { events, isPast, shortDate, type MyEvent } from '@/lib/data/supabase/events';
import { api, useSession } from '@/lib/data';
import type { Permission } from '@/lib/domain/permissions';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Toaster } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/useConfirm';
import { leaveSafely } from '@/lib/door/logout';
import { ErrorBoundary } from '@/lib/monitoring';
import { Icon } from '@/components/ui/Icon';
import { LoadingState } from '@/components/ui/LoadingState';
import { InstallApp, useAppInstall } from './InstallApp';
import { DosPasos, useMfaNeed } from '@/components/panel/DosPasos';

export const MENU_ITEM = 'flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-ctl)] px-3 text-left text-[15px] text-ink hover:bg-surface-3';

/** Marco de las apps de la noche (puerta, barra): pantalla completa, botones grandes. */
/**
 * Dirección "Backstage": la cabecera es una sola línea (nombre + estado) y todo lo que no se usa
 * en cada venta/ingreso vive en el menú. La pantalla queda para la tarea.
 */
export function StaffShell({ title, perm, right, status, menu, wide, children }: { title: string; perm: Permission; right?: ReactNode; status?: ReactNode; menu?: ReactNode; /** Usa todo el ancho (la carta de la barra). */ wide?: boolean; children: ReactNode }) {
  const session = useSession();
  const { confirm, dialog } = useConfirm();
  const installation = useAppInstall();
  // F9.1: si la cuenta tiene el segundo paso activado, se pide el código (solo con señal: sin señal no se frena a nadie).
  const mfa = useMfaNeed(false);
  // Modo sin señal: la pantalla de puerta/barra queda guardada en el celular (public/staff/sw.js).
  useEffect(() => {
    if ('serviceWorker' in navigator && location.pathname.startsWith('/staff/')) {
      navigator.serviceWorker.register('/staff/sw.js', { scope: '/staff/' }).catch(() => undefined);
    }
  }, []);
  useEffect(() => {
    document.documentElement.classList.add('has-bottom-nav');
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, []);
  if (!session.ready)
    return <LoadingState fullPage label={`Abriendo ${title.toLowerCase()}…`} detail="Comprobando tu acceso del equipo." />;
  if (mfa === 'verificar' && navigator.onLine) return <DosPasos need="verificar" next={location.pathname} />;
  if (!session.user || !session.can(perm))
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <Card className="max-w-sm p-6 text-center">
          <h1 className="mb-2 text-lg font-bold">{title}</h1>
          <p className="mb-5 text-sm text-muted">{session.user ? 'Tu usuario no tiene acceso a esta pantalla.' : 'Ingresá con el usuario del equipo.'}</p>
          <div className="flex flex-col gap-2">
            <LinkButton href={`/login?next=${encodeURIComponent(location.pathname)}${session.user ? '&cambiar=1' : ''}`} variant="primary">{session.user ? 'Ingresar con otra cuenta' : 'Ingresar'}</LinkButton>
            <LinkButton href={session.user ? '/panel' : '/'} variant="ghost">{session.user ? 'Ir al panel' : 'Volver a la web'}</LinkButton>
          </div>
        </Card>
      </div>
    );
  return (
    <div className="min-h-dvh">
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-20 flex items-center justify-between gap-3 border-b border-line bg-bg px-4 py-2">
        <div className="flex min-w-0 items-baseline gap-3">
          <h1 className="staff-title truncate text-lg font-bold [font-stretch:112%]">{title}</h1>
          {status}
        </div>
        <div className="flex items-center gap-1 text-sm">
          {right}
          <details className="group relative">
            <summary aria-label="Menú" className="grid size-11 cursor-pointer list-none place-items-center rounded-[var(--radius-ctl)] border border-line-strong text-ink hover:bg-surface-2 hover:text-ink [&::-webkit-details-marker]:hidden">
              <Icon name="more" size={22} />
            </summary>
            <div className="absolute top-12 right-0 z-30 flex w-64 flex-col rounded-[var(--radius-box)] border border-line-strong bg-surface-2 p-1.5 shadow-[var(--shadow-float)]" onClick={(e) => { if ((e.target as HTMLElement).closest('button,a')) (e.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>
              {menu}
              <a href="/panel" className={MENU_ITEM}>Menú del equipo</a>
              {perm !== 'door.scan' && session.can('door.scan') && <a href="/staff/puerta" className={MENU_ITEM}>Ir a Puerta</a>}
              {perm !== 'bar.charge' && session.can('bar.charge') && <a href="/staff/barra" className={MENU_ITEM}>Ir a Barra</a>}
              <a href="/mi-cuenta" className={MENU_ITEM}>Mis entradas</a>
              <button type="button" className={MENU_ITEM} onClick={async () => { if (!(await leaveSafely(session.user!.id, confirm))) return; await api.logout(); location.href = '/login'; }}>Salir <span className="ml-auto text-faint">{session.user.name.split(' ')[0]}</span></button>
            </div>
          </details>
        </div>
      </header>
      <EventLine perm={perm} />
      <main id="contenido" className={`mx-auto px-4 pt-4 pb-24 ${wide ? 'max-w-[1920px] lg:px-6' : 'max-w-6xl'}`}><InstallApp appName={perm === 'bar.charge' ? 'Barra' : 'Puerta'} state={installation} /><ErrorBoundary area={`staff/${title}`}><FeatureGate perm={perm}>{children}</FeatureGate></ErrorBoundary></main>
      {dialog}
      <Toaster />
    </div>
  );
}

/** Esta noche: empieza en las próximas 10 h o empezó hace menos de 14 h (igual que la base). */
const isTonight = (e: MyEvent, now = Date.now()) => { const t = new Date(e.date).getTime(); return t <= now + 10 * 3600e3 && t >= now - 14 * 3600e3; };

/**
 * En qué fecha está trabajando este celular. Si la fiesta de esta noche es otra, lo dice bien grande:
 * un QR solo vale en la fecha para la que se compró.
 */
function EventLine({ perm }: { perm: Permission }) {
  const [list, setList] = useState<MyEvent[] | null>(() => events.cached());
  useEffect(() => { void events.mine().then((r) => { if (r.ok) setList(r.value); }); }, []);
  // La fecha abierta en este celular ya terminó y hay una sola próxima: se pasa sola a esa.
  const finished = list?.find((e) => e.id === activeEventId && isPast(e));
  const onlyNext = list?.filter((e) => !isPast(e));
  useEffect(() => {
    if (!sandboxEventId && finished && onlyNext?.length === 1) chooseEvent(onlyNext[0].id, location.pathname);
  }, [finished?.id, onlyNext?.length]);  // eslint-disable-line react-hooks/exhaustive-deps
  if (sandboxEventId || !list) return null;
  const current = list.find((e) => e.id === activeEventId);
  const upcoming = list.filter((e) => !isPast(e));
  const tonight = list.find((e) => isTonight(e) && e.id !== activeEventId && e.roles.some((r) => r === 'owner' || (perm === 'door.scan' ? r === 'puerta' : r === 'barra')));
  const here = location.pathname;
  // La fecha abierta en este celular ya terminó: con una sola fecha próxima se pasa sola; con varias, se pide elegir.
  if (current && isPast(current) && upcoming.length > 0 && !tonight) {
    if (upcoming.length === 1) return null; // se pasa sola (ver el efecto de arriba)
    return (
      <div role="alert" className="staff-event-alert">
        <p><b>La fiesta del {shortDate(current.date)} ya terminó.</b> Elegí la fecha con la que vas a trabajar.</p>
        <a className="staff-event-switch inline-flex items-center" href={`/panel/fechas?next=${encodeURIComponent(here)}`}>Elegir fecha</a>
      </div>
    );
  }
  if (tonight)
    return (
      <div role="alert" className="staff-event-alert">
        <p><b>Esta noche es la fiesta del {shortDate(tonight.date)}.</b> Estás en la del {current ? shortDate(current.date) : 'otra fecha'}: los QR de esta noche no van a pasar.</p>
        <button type="button" className="staff-event-switch" onClick={() => chooseEvent(tonight.id, here)}>Pasar a la del {shortDate(tonight.date)}</button>
      </div>
    );
  if (!current || upcoming.length < 2) return null;
  return (
    <p className="staff-event-line">
      <span>Fecha: <b>{shortDate(current.date)}</b> · {current.venue}</span>
      <a href={`/panel/fechas?next=${encodeURIComponent(here)}`}>Cambiar</a>
    </p>
  );
}

/** Fecha donde la barra (o la puerta) la maneja el lugar: la app no cobra ni escanea, y lo dice claro. */
function FeatureGate({ perm, children }: { perm: Permission; children: ReactNode }) {
  const [list, setList] = useState<MyEvent[] | null>(() => events.cached());
  useEffect(() => { void events.mine().then((r) => { if (r.ok) setList(r.value); }); }, []);
  const current = sandboxEventId ? undefined : list?.find((e) => e.id === activeEventId);
  const off = current && (perm === 'bar.charge' ? !current.bar : perm === 'door.scan' ? !current.door : false);
  if (!off) return <>{children}</>;
  const what = perm === 'bar.charge' ? 'la barra' : 'la puerta';
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center" aria-labelledby="sin-funcion">
      <h2 id="sin-funcion" className="staff-title text-[28px]">En esta fecha {what} la maneja el lugar</h2>
      <p className="text-muted">El {shortDate(current.date)} en {current.venue} no {perm === 'bar.charge' ? 'cobramos con el sistema' : 'controlamos el ingreso con el sistema'}. Si es un error, un dueño lo cambia en el panel, en "Datos del evento".</p>
      <a href={`/panel/fechas?next=${encodeURIComponent(location.pathname)}`} className="mt-2 inline-flex min-h-12 items-center rounded-full bg-chrome px-6 font-bold text-on-chrome">Cambiar de fecha</a>
    </section>
  );
}
