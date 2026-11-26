import { useEffect, useRef } from 'react';
import { useDB, useLoadState, useSession } from '@/lib/data';
import { isSiteGateActive } from '@/lib/domain/siteGate';
import { Icon } from '@/components/ui/Icon';

/** Inicial para el círculo de la cuenta (la primera letra del nombre, o del mail). */
const initialOf = (name?: string, email?: string) => ((name || email || '?').trim().charAt(0) || '?').toUpperCase();

/**
 * Menú de cuenta de la web: como el cartel de la fiesta. Con sesión, el botón es un círculo con tu inicial;
 * sin sesión, "Acceder". Las opciones viven en un desplegable compacto con filas táctiles.
 */
export default function AccountLink() {
  const { user, can } = useSession();
  const db = useDB();
  const load = useLoadState();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const admin = can('panel.access');
  const restricted = !load.ready || isSiteGateActive(db.settings);
  const closeMenu = () => { if (detailsRef.current) detailsRef.current.open = false; };

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (detailsRef.current?.open && !detailsRef.current.contains(event.target as Node)) closeMenu();
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !detailsRef.current?.open) return;
      closeMenu();
      detailsRef.current.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', closeEscape); };
  }, []);

  const links = [
    !user && { href: '/login', label: 'Iniciar sesión' },
    !user && { href: '/registro', label: 'Registrarme' },
    !restricted && { href: '/mi-cuenta', label: 'Mis entradas' },
    !restricted && { href: '/premios', label: 'Premios' },
    admin && { href: '/panel', label: 'Panel' },
  ].filter(Boolean) as { href: string; label: string }[];
  const here = typeof location !== 'undefined' ? location.pathname : '';

  return (
    <details ref={detailsRef} className="account group relative z-[70]" onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) closeMenu();
    }}>
      {user ? (
        <summary aria-label="Abrir menú de cuenta" className="account-avatar web-action [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true">{initialOf(user.name, user.email)}</span>
        </summary>
      ) : (
        <summary className="account-enter web-action flex min-h-11 list-none items-center [&::-webkit-details-marker]:hidden">
          <span className="account-enter-face">
            Acceder
            <svg viewBox="0 0 24 24" className="size-3.5 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true">
              <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </summary>
      )}

      <div className="account-menu">
        {user && (
          <div className="account-who">
            <span aria-hidden="true" className="account-who-initial">{initialOf(user.name, user.email)}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{user.name}</span>
              <span className="block truncate text-xs text-muted">{user.email}</span>
            </span>
          </div>
        )}

        <nav aria-label="Cuenta" onClick={closeMenu}>
          <ul className="account-links">
            {links.map((l) => (
              <li key={l.href}>
                <a href={l.href} aria-current={here === l.href ? 'page' : undefined} className="account-link">
                  <span>{l.label}</span>
                  <Icon name="chevron" size={16} />
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {user && (
          <button
            type="button"
            className="account-logout"
            onClick={async () => { closeMenu(); const { api } = await import('@/lib/data'); await api.logout(); location.href = '/'; }}
          >
            Cerrar sesión
          </button>
        )}
      </div>
    </details>
  );
}
