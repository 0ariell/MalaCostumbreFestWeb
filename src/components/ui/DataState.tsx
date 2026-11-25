import { useEffect, type ReactNode } from 'react';
import { recordError } from '@/lib/errorLog';

/**
 * Piezas de la regla de los cuatro estados (plan 13 · A.2): cargando → esqueleto con la forma final,
 * error → qué pasó + Reintentar en pantalla. Nunca se mezclan con "0" o "vacío" mientras carga.
 */

/** Reserva el lugar del contenido; el brillo suave se apaga al reducir movimiento. */
export function Skeleton({ className = '', strong = false }: { className?: string; strong?: boolean }) {
  return <div aria-hidden className={`ui-skeleton rounded-[var(--radius-ctl)] ${strong ? 'bg-surface-3' : 'bg-surface-2'} ${className}`} />;
}

/** Contenedor de esqueletos: avisa a lectores de pantalla que está cargando. */
export function SkeletonGroup({ label = 'Cargando información…', className = '', children }: { label?: string; className?: string; children: ReactNode }) {
  return <div role="status" aria-busy="true" aria-label={label} className={className}><span className="sr-only">{label}</span>{children}</div>;
}

/** Error que bloquea: queda en pantalla con Reintentar (nunca un aviso que se va solo). */
export function ErrorState({ title = 'No pudimos cargar los datos.', message, retry, className = '' }: { title?: string; message?: string; retry?: () => void; className?: string }) {
  useEffect(() => { if (message) recordError(message, { area: title, source: 'pantalla' }); }, [message, title]);
  return (
    <div role="alert" className={`rounded-[var(--radius-box)] border border-bad/40 bg-bad/8 px-4 py-4 ${className}`}>
      <p className="font-semibold">{title}</p>
      {message && <p className="mt-1 text-sm text-muted">{message}</p>}
      {retry && <button type="button" onClick={retry} className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-ctl)] border border-line-strong px-4 text-sm font-semibold hover:bg-surface-2">Reintentar</button>}
    </div>
  );
}
