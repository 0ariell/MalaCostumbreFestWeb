import { useEffect, type ReactNode } from 'react';
import { api, useSession } from '@/lib/data';
import type { Permission } from '@/lib/domain/permissions';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Toaster } from '@/components/ui/toast';
import { ErrorBoundary } from '@/lib/monitoring';

/** Marco de las apps de la noche (puerta, barra): pantalla completa, botones grandes. */
export function StaffShell({ title, perm, right, children }: { title: string; perm: Permission; right?: ReactNode; children: ReactNode }) {
  const session = useSession();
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
    return (
      <div className="flex min-h-dvh flex-col gap-4 p-4" role="status" aria-busy="true">
        <span className="sr-only">Verificando tu acceso…</span>
        <div className="h-12 w-40 animate-pulse rounded-[var(--radius-ctl)] bg-surface-2" />
        <div className="flex-1 animate-pulse rounded-[var(--radius-box)] bg-surface-2" />
      </div>
    );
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
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur-md">
        <div>
          <h1 className="text-xl font-bold [font-stretch:112%]">{title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-sm">
          {right}
          {session.can('panel.access') && <a href="/panel" className="inline-flex min-h-11 items-center px-2 text-muted hover:text-ink">Panel</a>}
          <span className="px-2 text-muted">{session.user.name.split(' ')[0]}</span>
          <button className="inline-flex min-h-11 cursor-pointer items-center px-2 text-muted hover:text-ink" onClick={async () => { await api.logout(); location.href = '/login'; }}>Salir</button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-5 pb-24"><ErrorBoundary area={`staff/${title}`}>{children}</ErrorBoundary></main>
      <Toaster />
    </div>
  );
}
