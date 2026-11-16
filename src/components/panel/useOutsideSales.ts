import { useCallback, useEffect, useState } from 'react';
import { transactions } from '@/lib/data/supabase/transactions';
import type { OutsideSale } from '@/lib/domain/transactions';
import { useLiveRefresh } from '@/lib/realtime/changes';

export function useOutsideSales() {
  const [rows, setRows] = useState<OutsideSale[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    const r = await transactions.outsideSales();
    if (r.ok) { setRows(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useLiveRefresh(['outside_sales'], () => void reload(), 30_000);
  return { rows: rows ?? [], ready: rows !== null, error, reload };
}
