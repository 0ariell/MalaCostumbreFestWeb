/**
 * Lo cobrado por tanda, sumado en la base (`batch_collected`, plan F5.4): compras pagadas, cantidad × precio de cada
 * renglón. Corre con los permisos de quien la pide (el dueño ve todas las compras de su fecha).
 */
import { activeEventId } from '@/config/supabase';
import { rpc } from '@/lib/data/client';
import { fail, ok, type Result } from '@/lib/domain/types';

/** null si no tiene la forma esperada ({ "<tanda>": número }). */
export function parseBatchCollected(v: unknown): Record<string, number> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    const x = Number(n);
    if (n === null || typeof n === 'boolean' || !Number.isFinite(x)) return null;
    out[k] = x;
  }
  return out;
}

export async function batchCollected(signal?: AbortSignal): Promise<Result<Record<string, number>>> {
  const r = await rpc<unknown>('batch_collected', { p_event: activeEventId }, { signal, failMessage: 'No se pudo calcular lo cobrado por tanda.' });
  if (!r.ok) return r;
  const v = parseBatchCollected(r.value);
  return v ? ok(v) : fail('No se pudo calcular lo cobrado por tanda.');
}
