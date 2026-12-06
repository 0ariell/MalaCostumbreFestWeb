/**
 * Página de Ventas calculada en la base (`sales_page`, plan F5.3). Corre con los permisos de quien la pide: la base
 * devuelve solo las compras que esa cuenta ya puede ver.
 */
import { activeEventId } from '@/config/supabase';
import { rpc } from '@/lib/data/client';
import { fail, ok, type Order, type Result } from '@/lib/domain/types';

export type SalesStatus = '' | 'confirmadas' | 'pendientes' | 'anuladas';
export interface SalesFilters {
  /** null = todas las que ve; si no, solo estas públicas. */
  promoters: string[] | null;
  status: SalesStatus;
  /** Sin filtro de estado, también lista las pendientes. */
  owner: boolean;
  type: string;
  /** '' todas, '-' directo (sin pública), o el id de una pública. */
  promoter: string;
  q: string;
}
export interface SalesCursor { created: string; id: string }
export interface SalesPage {
  rows: Order[];
  counts: { confirmadas: number; pendientes: number; anuladas: number };
  paid: { count: number; gross: number; mp: number; transfer: number; cash: number };
  matching: number;
  next: SalesCursor | null;
}

const camel = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v ?? undefined]));
const num = (v: unknown) => (Number.isFinite(Number(v)) && v !== null && v !== undefined && v !== '' ? Number(v) : NaN);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);

/** null si no tiene la forma esperada (nunca se muestra una lista a medias). */
export function parseSalesPage(v: unknown): SalesPage | null {
  const r = obj(v);
  const counts = obj(r?.counts);
  const paid = obj(r?.paid);
  if (!r || !counts || !paid || !Array.isArray(r.rows)) return null;
  const c = { confirmadas: num(counts.confirmadas), pendientes: num(counts.pendientes), anuladas: num(counts.anuladas) };
  const p = { count: num(paid.count), gross: num(paid.gross), mp: num(paid.mp), transfer: num(paid.transfer), cash: num(paid.cash) };
  const matching = num(r.matching);
  if (![...Object.values(c), ...Object.values(p), matching].every(Number.isFinite)) return null;
  const rows: Order[] = [];
  for (const raw of r.rows) {
    const o = obj(raw);
    if (!o || typeof o.id !== 'string' || typeof o.created_at !== 'string') return null;
    const items = Array.isArray(o.items) ? o.items.map((i) => camel(obj(i) ?? {})) : [];
    rows.push({ ...camel(o), items } as unknown as Order);
  }
  const n = obj(r.next);
  const next = n && typeof n.created === 'string' && typeof n.id === 'string' ? { created: n.created, id: n.id } : null;
  return { rows, counts: c, paid: p, matching, next };
}

export async function salesPage(f: SalesFilters, limit: number, after: SalesCursor | null, signal?: AbortSignal): Promise<Result<SalesPage>> {
  const r = await rpc<unknown>('sales_page', {
    p_event: activeEventId, p_promoters: f.promoters, p_status: f.status, p_owner: f.owner,
    p_type: f.type || null, p_promoter: f.promoter, p_q: f.q.trim(),
    p_after_created: after?.created ?? null, p_after_id: after?.id ?? null, p_limit: limit,
  }, { signal, failMessage: 'No se pudieron cargar las ventas.' });
  if (!r.ok) return r;
  const page = parseSalesPage(r.value);
  return page ? ok(page) : fail('No se pudieron cargar las ventas.');
}

/** Todas las que coinciden (para exportar), de a 500. */
export async function allSales(f: SalesFilters, signal?: AbortSignal): Promise<Result<Order[]>> {
  const out: Order[] = [];
  let after: SalesCursor | null = null;
  for (let i = 0; i < 200; i++) {
    const r = await salesPage(f, 500, after, signal);
    if (!r.ok) return r;
    out.push(...r.value.rows);
    if (!r.value.next) return ok(out);
    after = r.value.next;
  }
  return fail('Hay demasiadas ventas para exportar de una vez.');
}
