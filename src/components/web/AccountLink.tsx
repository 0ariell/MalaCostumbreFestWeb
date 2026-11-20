import { useEffect, useRef, type CSSProperties } from 'react';
import { useDB, useLoadState, useSession } from '@/lib/data';
import { isSiteGateActive } from '@/lib/domain/siteGate';
import { Icon } from '@/components/ui/Icon';

/** Inicial para el círculo de la cuenta (la primera letra del nombre, o del mail). */
const initialOf = (name?: string, email?: string) => ((name || email || '?').trim().charAt(0) || '?').toUpperCase();

/**
 * Menú de cuenta de la web: como el cartel de la fiesta. Con sesión, el botón es un círculo con tu inicial;
 * sin sesión, "Acceder". Al abrir baja un panel negro con las opciones en letra de flyer, que caen una tras otra
 * (se ve igual en el celular: no depende del puntero).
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
    <details ref={detailsRef} className="account group relative z-[70]">
      {user ? (
        <summary aria-label="Abrir menú de cuenta" className="account-avatar [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true">{initialOf(user.name, user.email)}</span>
        </summary>
      ) : (
        <summary aria-label="Abrir menú de acceso" className="account-enter [&::-webkit-details-marker]:hidden">
          <span>Acceder</span>
          <svg viewBox="0 0 24 24" className="size-4 transition-transform duration-200 group-open:rotate-180" aria-hidden="true">
            <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>
      )}

      <div className="account-menu">
        {user && (
          <div className="account-who" style={{ '--i': 0 } as CSSProperties}>
            <span aria-hidden="true" className="account-who-initial">{initialOf(user.name, user.email)}</span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold text-white">{user.name}</span>
              <span className="block truncate text-[13px] text-muted">{user.email}</span>
            </span>
          </div>
        )}

        <nav aria-label="Cuenta" onClick={closeMenu}>
          <ul className="account-links">
            {links.map((l, i) => (
              <li key={l.href} style={{ '--i': i + 1 } as CSSProperties}>
                <a href={l.href} aria-current={here === l.href ? 'page' : undefined} className="account-link">
                  <span>{l.label}</span>
                  <Icon name="chevron" size={20} />
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {user && (
          <button
            type="button"
            style={{ '--i': links.length + 1 } as CSSProperties}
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
