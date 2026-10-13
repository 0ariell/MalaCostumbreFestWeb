import type { ReactNode } from 'react';
import { useDB, useSession } from '@/lib/data';
import { teamOf } from '@/lib/domain/commissions';

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="display mt-1.5 text-[clamp(18px,3vw,24px)]">{title}</h1>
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
