import { SITE_SEED } from '@/config/siteIdentity';
import { useSession } from '@/lib/data';
import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Star } from '@/components/ui/Star';

export function NoAccess({ section }: { section: string }) {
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
