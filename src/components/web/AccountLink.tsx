import { useSession } from '@/lib/data';
import { homeFor } from '@/lib/domain/permissions';

export default function AccountLink() {
  const { user, roles } = useSession();
  if (!user) return <a href="/login" className="inline-flex min-h-11 items-center font-medium text-ink hover:text-chrome">Ingresar</a>;
  const home = homeFor(roles);
  return (
    <span className="flex items-center gap-5">
      {home !== '/mi-cuenta' && <a href={home} className="hidden min-h-11 items-center text-muted hover:text-ink sm:inline-flex">Panel</a>}
      <a href="/mi-cuenta" className="inline-flex min-h-11 items-center font-medium text-ink hover:text-chrome">Mis entradas</a>
    </span>
  );
}
