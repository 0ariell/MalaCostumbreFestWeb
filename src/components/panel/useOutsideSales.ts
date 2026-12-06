import { useCallback, useEffect, useState } from 'react';
import { transactions } from '@/lib/data/supabase/transactions';
import type { OutsideSale } from '@/lib/domain/transactions';
import { useLiveRefresh } from '@/lib/realtime/changes';

/** `enabled` false: no pide nada (Inicio la usa solo si el resumen de la base falla). */
export function useOutsideSales(enabled = true) {
  const [rows, setRows] = useState<OutsideSale[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    const r = await transactions.outsideSales();
    if (r.ok) { setRows(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { if (enabled) void reload(); }, [reload, enabled]);
  useLiveRefresh(enabled ? ['outside_sales'] : [], () => void reload(), 30_000);
  return { rows: rows ?? [], ready: rows !== null, error, reload };
}
