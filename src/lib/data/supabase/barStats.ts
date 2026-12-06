/**
 * Crédito de barra y unidades vendidas por producto, sumados en la base (`bar_stats`, plan F5.4). Corre con los
 * permisos de quien la pide (el dueño ve toda su fecha).
 */
import { activeEventId } from '@/config/supabase';
import { rpc } from '@/lib/data/client';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface BarStats { wallets: number; sold: number; used: number; units: Record<string, number> }

const num = (v: unknown) => (v === null || v === undefined || typeof v === 'boolean' || v === '' ? NaN : Number(v));

/** null si no tiene la forma esperada. */
export function parseBarStats(v: unknown): BarStats | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const wallets = num(r.wallets), sold = num(r.sold), used = num(r.used);
  if (![wallets, sold, used].every(Number.isFinite) || !r.units || typeof r.units !== 'object' || Array.isArray(r.units)) return null;
  const units: Record<string, number> = {};
  for (const [k, q] of Object.entries(r.units as Record<string, unknown>)) {
    const n = num(q);
    if (!Number.isFinite(n)) return null;
    units[k] = n;
  }
  return { wallets, sold, used, units };
}

export async function barStats(signal?: AbortSignal): Promise<Result<BarStats>> {
  const r = await rpc<unknown>('bar_stats', { p_event: activeEventId }, { signal, failMessage: 'No se pudieron cargar los números de la barra.' });
  if (!r.ok) return r;
  const v = parseBarStats(r.value);
  return v ? ok(v) : fail('No se pudieron cargar los números de la barra.');
}
