/**
 * Búsqueda de Compradores en la base (`buyers_page`, plan F5.3). Corre con los permisos de quien la pide: la base
 * devuelve solo las entradas que esa cuenta ya puede ver (el dueño, las de su fecha).
 */
import { activeEventId } from '@/config/supabase';
import { rpc } from '@/lib/data/client';
import { fail, ok, type Result, type Ticket } from '@/lib/domain/types';

export interface BuyerRow extends Ticket { walletBalance?: number }
export interface BuyersPage { rows: BuyerRow[]; total: number }

const camel = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v ?? undefined]));

/** null si no tiene la forma esperada. */
export function parseBuyersPage(v: unknown): BuyersPage | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const total = Number(r.total);
  if (!Array.isArray(r.rows) || r.total === null || r.total === undefined || !Number.isFinite(total)) return null;
  const rows: BuyerRow[] = [];
  for (const raw of r.rows) {
    if (!raw || typeof raw !== 'object' || typeof (raw as { id?: unknown }).id !== 'string') return null;
    const t = camel(raw as Record<string, unknown>) as unknown as BuyerRow;
    rows.push({ ...t, walletBalance: t.walletBalance === undefined ? undefined : Number(t.walletBalance) });
  }
  return { rows, total };
}

export async function buyersPage(q: string, limit = 80, signal?: AbortSignal): Promise<Result<BuyersPage>> {
  const r = await rpc<unknown>('buyers_page', { p_event: activeEventId, p_q: q.trim(), p_limit: limit },
    { signal, failMessage: 'No se pudieron cargar los compradores.' });
  if (!r.ok) return r;
  const page = parseBuyersPage(r.value);
  return page ? ok(page) : fail('No se pudieron cargar los compradores.');
}
