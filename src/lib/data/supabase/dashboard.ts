/** Resumen de Inicio calculado en la base (`owner_dashboard`, plan F5.3). Solo dueños. */
import { activeEventId } from '@/config/supabase';
import { rpc } from '@/lib/data/client';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface OwnerDashboard {
  people: number; inside: number; capacity: number;
  gross: number; mp: number; transfer: number; cash: number; other: number; outsideGross: number; mpFees: number;
  barCreditSold: number; barCreditUsed: number;
  byPromoter: { userId: string; name: string; people: number; checkedIn: number; revenue: number }[];
  hourly: { t: string; people: number }[];
}

const NUMS = ['people', 'inside', 'capacity', 'gross', 'mp', 'transfer', 'cash', 'other', 'outsideGross', 'mpFees', 'barCreditSold', 'barCreditUsed'] as const;

/** null si no tiene la forma esperada (nunca se muestran números a medias). */
export function parseDashboard(v: unknown): OwnerDashboard | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (!NUMS.every((k) => Number.isFinite(Number(r[k])) && r[k] !== null && r[k] !== undefined)) return null;
  const out = Object.fromEntries(NUMS.map((k) => [k, Number(r[k])])) as Record<(typeof NUMS)[number], number>;
  const list = (x: unknown) => (Array.isArray(x) ? x as Record<string, unknown>[] : []);
  return {
    ...out,
    byPromoter: list(r.byPromoter).map((p) => ({ userId: String(p.userId), name: String(p.name ?? '—'), people: Number(p.people) || 0, checkedIn: Number(p.checkedIn) || 0, revenue: Number(p.revenue) || 0 })),
    hourly: list(r.hourly).map((h) => ({ t: String(h.t), people: Number(h.people) || 0 })),
  };
}

export async function ownerDashboard(signal?: AbortSignal): Promise<Result<OwnerDashboard>> {
  const r = await rpc<unknown>('owner_dashboard', { p_event: activeEventId }, { signal, failMessage: 'No se pudieron cargar los números.' });
  if (!r.ok) return r;
  const d = parseDashboard(r.value);
  return d ? ok(d) : fail('No se pudieron cargar los números.');
}
