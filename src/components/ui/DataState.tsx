import type { ReactNode } from 'react';

/**
 * Regla de los cuatro estados (plan 13 · A.2): cargando → esqueleto con la forma final,
 * error → qué pasó + Reintentar en pantalla, vacío → explicación + camino, con datos → contenido.
 * Nunca se mezclan: sin "0" ni "vacío" mientras carga, sin "la venta abre pronto" por un error.
 */
export interface LoadLike { ready: boolean; error: string | null | undefined; retry: () => void }

export function DataState({ load, skeleton, errorTitle = 'No pudimos cargar los datos.', empty, children }: {
  load: LoadLike;
  skeleton: ReactNode;
  errorTitle?: string;
  /** Lo que se muestra si ya cargó y no hay nada (null = no aplica). */
  empty?: ReactNode;
  children: ReactNode;
}) {
  if (!load.ready) return load.error ? <ErrorState title={errorTitle} message={load.error} retry={load.retry} /> : <>{skeleton}</>;
  return <>{empty ?? children}</>;
}

/** Bloque gris con pulso. La forma la da `className` (alto, ancho, radio). */
export function Skeleton({ className = '', strong = false }: { className?: string; strong?: boolean }) {
  return <div aria-hidden className={`animate-pulse rounded-[var(--radius-ctl)] ${strong ? 'bg-surface-3' : 'bg-surface-2'} ${className}`} />;
}

/** Contenedor de esqueletos: avisa a lectores de pantalla que está cargando. */
export function SkeletonGroup({ label = 'Cargando', className = '', children }: { label?: string; className?: string; children: ReactNode }) {
  return <div aria-busy="true" aria-label={label} className={className}>{children}</div>;
}

/** Error que bloquea: queda en pantalla con Reintentar (nunca un aviso que se va solo). */
export function ErrorState({ title = 'No pudimos cargar los datos.', message, retry, className = '' }: { title?: string; message?: string; retry?: () => void; className?: string }) {
  return (
    <div role="alert" className={`rounded-[var(--radius-box)] border border-bad/40 bg-bad/8 px-4 py-4 ${className}`}>
      <p className="font-semibold">{title}</p>
      {message && <p className="mt-1 text-sm text-muted">{message}</p>}
      {retry && <button type="button" onClick={retry} className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-ctl)] border border-line-strong px-4 text-sm font-semibold hover:bg-surface-2">Reintentar</button>}
    </div>
  );
}
