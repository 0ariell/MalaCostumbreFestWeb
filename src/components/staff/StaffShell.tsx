import { useEffect, type ReactNode } from 'react';
import { api, useSession } from '@/lib/data';
import type { Permission } from '@/lib/domain/permissions';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Toaster } from '@/components/ui/toast';

/** Marco de las apps de la noche (puerta, barra): pantalla completa, botones grandes. */
export function StaffShell({ title, perm, right, children }: { title: string; perm: Permission; right?: ReactNode; children: ReactNode }) {
  const session = useSession();
  useEffect(() => {
    document.documentElement.classList.add('has-bottom-nav');
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, []);
  if (!session.ready) return <div className="p-6 text-center" role="status">Verificando tu acceso…</div>;
  if (!session.user || !session.can(perm))
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <Card className="max-w-sm p-6 text-center">
          <h1 className="mb-2 text-lg font-bold">{title}</h1>
          <p className="mb-5 text-sm text-muted">{session.user ? 'Tu usuario no tiene acceso a esta pantalla.' : 'Ingresá con el usuario del equipo.'}</p>
          <LinkButton href={`/login?next=${encodeURIComponent(location.pathname)}`} variant="primary">Ingresar</LinkButton>
        </Card>
      </div>
    );
  return (
    <div className="min-h-dvh">
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur-md">
        <div>
          <h1 className="text-xl font-bold [font-stretch:112%]">{title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {right}
          {session.can('panel.access') && <a href="/panel" className="text-muted hover:text-ink">Panel</a>}
          <span className="text-muted">{session.user.name}</span>
          <button className="cursor-pointer text-muted hover:text-ink" onClick={async () => { await api.logout(); location.href = '/login'; }}>Salir</button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-5 pb-24">{children}</main>
      <Toaster />
    </div>
  );
}
