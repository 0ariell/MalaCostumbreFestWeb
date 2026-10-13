import { createContext, useContext, type ReactNode } from 'react';
import { useDB, useSession } from '@/lib/data';
import { teamOf } from '@/lib/domain/commissions';

/** Explicación de una línea de cada sección (la define PanelApp). Se muestra una sola vez, bajo el título. */
export const SectionHelp = createContext<string | undefined>(undefined);

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  const help = useContext(SectionHelp);
  description ??= help;
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 lg:mb-8">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight font-bold [font-stretch:110%] lg:text-[32px]">{title}</h1>
        {description && <p className="mt-1.5 text-[15px] text-muted">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/**
 * Alcance de datos del usuario actual (qué públicas puede ver).
 * Owner: todas · Organizador: su equipo + él · Pública: ella misma.
 * En producción este mismo recorte lo hace RLS en la base.
 */
export function useScope(): { all: boolean; promoterIds: Set<string> } {
  const { user, can } = useSession();
  const db = useDB();
  if (!user) return { all: false, promoterIds: new Set() };
  if (can('sales.view_all')) return { all: true, promoterIds: new Set(db.promoters.map((p) => p.userId)) };
  if (can('sales.view_team')) return { all: false, promoterIds: new Set([user.id, ...teamOf(db, user.id)]) };
  return { all: false, promoterIds: new Set([user.id]) };
}

export const nameOf = (db: { profiles: { id: string; name: string }[] }, id?: string) => db.profiles.find((p) => p.id === id)?.name ?? '—';
