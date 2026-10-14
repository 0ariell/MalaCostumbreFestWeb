import { useSession } from '@/lib/data';
import { homeFor } from '@/lib/domain/permissions';
import { PillLink } from './ui';

export default function AccountLink() {
  const { user, roles } = useSession();
  if (!user) return <span className="flex items-center gap-2"><PillLink href="/login" size="sm" tone="outline" className="min-h-11 !px-3 !text-[13px]">Iniciar sesión</PillLink><PillLink href="/registro" size="sm" className="min-h-11 !px-3 !text-[13px]">Registrarme</PillLink></span>;
  const home = homeFor(roles);
  return (
    <span className="flex items-center gap-2">
      {home !== '/mi-cuenta' && <PillLink href={home} size="sm" tone="outline" className="min-h-11 !px-3 !text-[13px]">Panel</PillLink>}
      <PillLink href="/mi-cuenta" size="sm" className="min-h-11 !px-3 !text-[13px]">Mis entradas</PillLink>
    </span>
  );
}
