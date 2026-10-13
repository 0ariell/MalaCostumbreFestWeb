import { useSession } from '@/lib/data';
import { homeFor } from '@/lib/domain/permissions';
import { buttonClass } from '@/components/ui/Button';

export default function AccountLink() {
  const { user, roles } = useSession();
  if (!user) return <a href="/login" className={buttonClass('secondary', 'sm')}>Ingresar</a>;
  const staff = homeFor(roles) !== '/mi-cuenta';
  return (
    <span className="flex items-center gap-1">
      {staff && <a href={homeFor(roles)} className="hidden rounded-full px-3 py-1.5 text-muted hover:text-ink sm:inline">Panel</a>}
      <a href="/mi-cuenta" className={buttonClass('secondary', 'sm')}>Mis entradas</a>
    </span>
  );
}
