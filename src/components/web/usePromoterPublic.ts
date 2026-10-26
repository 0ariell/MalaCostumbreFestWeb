import { useEffect, useState } from 'react';
import { sales } from '@/lib/data/supabase/sales';

/** Si la consulta falla no sabemos nada: nunca es prueba de que el código sea inválido. Ignora respuestas viejas. */
export function usePromoterPublic(value: string | null) {
  const code = value?.trim() ?? '';
  const [result, setResult] = useState<{ code: string; value: { name: string; can_sell: boolean } | null } | null>(null);
  useEffect(() => {
    if (!code) return;
    let live = true;
    const timer = setTimeout(() => {
      void sales.promoterPublic(code).then((r) => {
        if (live) setResult(r.ok ? { code, value: r.value } : null);
      }).catch(() => { if (live) setResult(null); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [code]);
  const current = code && result?.code === code ? result : null;
  return { name: current?.value?.can_sell ? current.value.name : undefined, invalid: !!current && (!current.value || current.value.can_sell === false) };
}
