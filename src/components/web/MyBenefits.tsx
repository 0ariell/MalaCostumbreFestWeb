import { useCallback, useEffect, useState } from 'react';
import { benefits, describeBenefit, type MyBenefit } from '@/lib/data/supabase/benefits';
import { Pill } from './ui';
import { report } from '@/components/ui/toast';

/** "Mis beneficios": lo que te regalaron, para canjear. Si quedó un link pendiente de antes de ingresar, se reclama solo. */
export function MyBenefits() {
  const [items, setItems] = useState<MyBenefit[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const pending = benefits.getPending();
    if (pending) await benefits.claim(pending);
    const r = await benefits.mine();
    if (r.ok) setItems(r.value);
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!items?.length) return null;
  async function redeem(b: MyBenefit) {
    setBusy(b.linkId);
    const r = await benefits.redeem(b.linkId);
    setBusy(null);
    if (report(r, b.kind === 'entrada' ? '¡Listo! Tu entrada ya está abajo, con su QR.' : b.kind === 'saldo' ? 'Saldo cargado en tu QR.' : 'Activado: mostrá tu QR en la barra.')) void load();
  }
  return (
    <section aria-labelledby="beneficios">
      <h2 id="beneficios" className="flyer scroll-mt-20 text-[30px]">Te regalaron</h2>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {items.map((b) => (
          <li key={b.linkId} className="flex items-center justify-between gap-4 py-4">
            <span className="min-w-0">
              <b className="block text-[17px]">{describeBenefit(b)}</b>
              <span className="block text-[14px] text-muted">{b.title}{b.kind === 'producto' || b.kind === 'descuento' ? '. Se usa en la barra con tu QR.' : ''}</span>
            </span>
            {b.revoked ? <span className="text-[14px] font-semibold text-bad-ink">Anulado</span>
              : b.redeemedAt ? <span className="text-[14px] font-semibold text-ok-ink">{b.kind === 'producto' || b.kind === 'descuento' ? 'Activo' : 'Canjeado'}</span>
              : <Pill size="sm" loading={busy === b.linkId} disabled={!!busy} onClick={() => redeem(b)}>Canjear</Pill>}
          </li>
        ))}
      </ul>
    </section>
  );
}
