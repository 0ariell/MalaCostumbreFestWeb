import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useSession } from '@/lib/data';
import { asDB, useRefs } from '@/lib/data/refs';
import { teamOf } from '@/lib/domain/reports';
import type { DB } from '@/lib/domain/types';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { LoadingState } from '@/components/ui/LoadingState';

/** Explicación de una línea de cada sección (la define PanelApp). Se muestra una sola vez, bajo el título. */
export const SectionHelp = createContext<string | undefined>(undefined);

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  const help = useContext(SectionHelp);
  description ??= help;
  return (
    <div className="panel-page-header mb-6 flex flex-wrap items-end justify-between gap-3 lg:mb-8">
      <div className="min-w-0">
        <h1 className="title-page">{title}</h1>
        {description && <p className="mt-2 max-w-[62ch] text-[16px] text-pretty text-muted">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/**
 * Alcance de datos del usuario actual (qué públicas puede ver), con los datos básicos de la fecha (F5.4).
 * Owner: todas · Organizador: su equipo + él · Pública: ella misma.
 * En producción este mismo recorte lo hace RLS en la base.
 */
export function useScope(mode: 'default' | 'own' | 'team' = 'default'): { all: boolean; promoterIds: Set<string> } {
  const { user, can } = useSession();
  const refs = useRefs().data;
  return useMemo(() => {
    if (!user) return { all: false, promoterIds: new Set<string>() };
    const db = refs ? asDB(refs) : null;
    const team = (id: string) => (db ? teamOf(db, id) : []);
    if (mode === 'own') return { all: false, promoterIds: new Set([user.id]) };
    if (mode === 'team') return { all: false, promoterIds: new Set(team(user.id)) };
    if (can('sales.view_all')) return { all: true, promoterIds: new Set((refs?.promoters ?? []).map((p) => p.userId)) };
    if (can('sales.view_team')) return { all: false, promoterIds: new Set([user.id, ...team(user.id)]) };
    return { all: false, promoterIds: new Set([user.id]) };
  }, [user, can, refs, mode]);
}

export const nameOf = (db: { profiles: { id: string; name: string }[] }, id?: string) => db.profiles.find((p) => p.id === id)?.name ?? '—';

/** Esqueleto con la forma de una sección: título, tarjetas y lista (nunca "vacío" mientras carga). */
export function SectionSkeleton({ label = 'Cargando esta sección…' }: { label?: string }) {
  return (
    <SkeletonGroup>
      <LoadingState label={label} className="mb-4" />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-[var(--radius-box)]" />)}</div>
      <div className="flex flex-col gap-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}</div>
    </SkeletonGroup>
  );
}

/** Error de carga con reintento (en pantalla, no en un aviso que se va solo). */
export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return <ErrorState message={message} retry={retry} />;
}

const BaseDB = createContext<DB | null>(null);

/**
 * Espera los datos básicos compartidos de la fecha (F5.4) y se los pasa a la sección con la forma del store de
 * "toda la base" (lo que no está en los datos básicos va vacío). Mientras cargan, el esqueleto; si fallan, Reintentar.
 */
export function RefsGate({ children }: { children: ReactNode }) {
  const refs = useRefs();
  const db = useMemo(() => (refs.data ? asDB(refs.data) : null), [refs.data]);
  if (!db) return refs.error ? <LoadError message={refs.error} retry={() => void refs.refetch()} /> : <SectionSkeleton />;
  return <BaseDB.Provider value={db}>{children}</BaseDB.Provider>;
}

/** Los datos básicos de la fecha, dentro de un `RefsGate`. */
export function useBaseDB(): DB {
  const db = useContext(BaseDB);
  if (!db) throw new Error('useBaseDB fuera de RefsGate');
  return db;
}
