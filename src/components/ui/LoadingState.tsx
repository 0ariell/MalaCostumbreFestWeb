import { BrandLogoSources, isBrandLogo } from './BrandLogo';
import { SITE_SEED } from '@/config/siteIdentity';

/** Indicador compartido, con movimiento solo mientras espera. */
export function LoadingGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={`loading-glyph ${className}`}>
      <circle cx="16" cy="16" r="14" stroke="currentColor" opacity=".14" />
      <g className="loading-glyph-orbit"><path d="M16 2a14 14 0 0 1 14 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></g>
      {SITE_SEED.identity.showMark && <path d="M16 7c0 6-3 9-9 9 6 0 9 3 9 9 0-6 3-9 9-9-6 0-9-3-9-9Z" fill="currentColor" />}
    </svg>
  );
}
/** Carga inicial o de un bloque. El mensaje describe la tarea; nunca simula porcentajes ni un resultado. */
export function LoadingState({ label = 'Cargando información…', detail, brand = false, fullPage = false, className = '', identity = SITE_SEED.identity }: {
  label?: string; detail?: string; brand?: boolean; fullPage?: boolean; className?: string;
  identity?: { loadingLogo: string; name: string };
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={`loading-state ${fullPage ? 'loading-state-page' : ''} ${brand ? 'loading-state-brand' : ''} ${className}`}>
      {brand && identity.loadingLogo && <picture className="contents">{isBrandLogo(identity.loadingLogo) && <BrandLogoSources />}<img src={identity.loadingLogo} alt={identity.name} width="1705" height="922" className="loading-state-logo object-contain" fetchPriority="high" /></picture>}
      <div className="loading-state-message"><LoadingGlyph /><p>{label}</p></div>
      {detail && <p className="loading-state-detail">{detail}</p>}
    </div>
  );
}
