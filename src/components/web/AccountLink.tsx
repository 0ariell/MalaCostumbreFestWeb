import { useSession } from '@/lib/data';
import { homeFor } from '@/lib/domain/permissions';
import { PillLink } from './ui';

/**
 * Cuenta en el encabezado. Nunca compite con comprar (la acción principal de la página):
 * un link de texto y, a lo sumo, una píldora con borde. Nada en blanco lleno acá arriba.
 */
const textLink = 'inline-flex min-h-11 items-center px-2 text-[14px] font-semibold text-white/85 hover:text-white';
export default function AccountLink() {
  const { user, roles } = useSession();
  if (!user) {
    // En la pantalla de ingreso no se ofrece ingresar (y en la de registro, no se ofrece registrarse).
    const here = typeof location !== 'undefined' ? location.pathname : '';
    return (
      <span className="flex items-center gap-1">
        {here !== '/login' && <a href="/login" className={textLink}>Iniciar sesión</a>}
        {here !== '/registro' && <PillLink href="/registro" size="head" tone="outline">Registrarme</PillLink>}
      </span>
    );
  }
  const home = homeFor(roles);
  return (
    <span className="flex items-center gap-1">
      {home !== '/mi-cuenta' && <a href={home} className={textLink}>Panel</a>}
      <PillLink href="/mi-cuenta" size="head" tone="outline">Mis entradas</PillLink>
    </span>
  );
}
