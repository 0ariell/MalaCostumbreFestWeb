import { useEffect, useRef } from 'react';
import { useDB, useLoadState, useSession } from '@/lib/data';

const menuLink = 'group flex min-h-12 items-center justify-between rounded-[14px] px-3.5 text-[15px] font-semibold text-ink transition-colors hover:bg-white/[.08] focus-visible:bg-white/[.08]';

function MenuArrow() {
  return <span aria-hidden="true" className="text-[19px] leading-none text-chrome opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100">›</span>;
}

/** Navegación pública de cuenta: una sola entrada para registrarse, entrar, premios y tickets. */
export default function AccountLink() {
  const { user, can } = useSession();
  const db = useDB();
  const load = useLoadState();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const admin = can('panel.access');
  const gateUntil = db.settings.siteGateUntil ? Date.parse(db.settings.siteGateUntil) : 0;
  const restricted = !load.ready || (!!db.settings.siteGateEnabled && Number.isFinite(gateUntil) && gateUntil > Date.now());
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

  return (
    <details ref={detailsRef} className="group relative z-[70]">
      <summary
        aria-label={user ? 'Abrir menú de cuenta' : 'Abrir menú de acceso'}
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-white/30 px-3.5 text-[14px] font-semibold text-white/90 transition-colors hover:border-white/70 hover:bg-white/10 group-open:border-chrome/65 group-open:bg-white/[.09] [&::-webkit-details-marker]:hidden"
      >
        <span>{user ? 'Mi cuenta' : 'Acceder'}</span>
        <svg viewBox="0 0 24 24" className="size-4 transition-transform duration-200 group-open:rotate-180" aria-hidden="true">
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>

      <div className="account-menu absolute top-[calc(100%+10px)] right-0 z-[80] w-[min(19rem,calc(100vw-2rem))] overflow-hidden rounded-[20px] border border-line-strong bg-[#15101c]/[.98] p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,.95)] backdrop-blur-xl">
        {user && (
          <div className="mx-1 mt-1 rounded-[14px] border border-white/[.07] bg-white/[.035] px-3.5 py-3">
            <p className="truncate text-[15px] font-semibold text-white">{user.name}</p>
            <p className="mt-0.5 truncate text-[13px] text-muted">{user.email}</p>
          </div>
        )}

        <nav aria-label="Cuenta" className="flex flex-col gap-0.5 p-1" onClick={closeMenu}>
          {!user && <a href="/login" className={menuLink}><span>Iniciar sesión</span><MenuArrow /></a>}
          {!user && <a href="/registro" className={menuLink}><span>Registrarme</span><MenuArrow /></a>}
          {!restricted && <a href="/mi-cuenta" className={menuLink}><span>Mis entradas</span><MenuArrow /></a>}
          {!restricted && <a href="/premios" className={menuLink}><span>Premios</span><MenuArrow /></a>}
          {admin && <a href="/panel" className={menuLink}><span>Panel</span><MenuArrow /></a>}
        </nav>

        {user && (
          <button
            type="button"
            className="mx-1 flex min-h-11 w-[calc(100%-.5rem)] items-center rounded-[14px] border-t border-line px-3.5 text-left text-[15px] font-semibold text-muted transition-colors hover:bg-white/[.06] hover:text-ink"
            onClick={async () => { closeMenu(); const { api } = await import('@/lib/data'); await api.logout(); location.href = '/'; }}
          >
            Cerrar sesión
          </button>
        )}
      </div>
    </details>
  );
}
