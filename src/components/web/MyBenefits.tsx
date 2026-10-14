import { useCallback, useEffect, useState } from 'react';
import { benefits, describeBenefit, type MyBenefit } from '@/lib/data/supabase/benefits';
import { Button } from '@/components/ui/Button';
import { Badge, Card, ListRow } from '@/components/ui/primitives';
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
    <Card as="section" className="border-violet/40">
      <h2 id="beneficios" className="mb-2 scroll-mt-20 text-[15px] font-semibold">Mis beneficios</h2>
      {items.map((b) => (
        <ListRow key={b.linkId}>
          <span className="min-w-0">
            <b className="font-medium">{describeBenefit(b)}</b>
            <span className="block text-xs text-muted">{b.title}{b.kind === 'producto' || b.kind === 'descuento' ? ' · se usa en la barra con tu QR' : ''}</span>
          </span>
          {b.revoked ? <Badge tone="bad">Anulado</Badge>
            : b.redeemedAt ? <Badge tone="ok">{b.kind === 'producto' || b.kind === 'descuento' ? 'Activo' : 'Canjeado'}</Badge>
            : <Button size="sm" variant="primary" loading={busy === b.linkId} disabled={!!busy} onClick={() => redeem(b)}>Canjear</Button>}
        </ListRow>
      ))}
    </Card>
  );
}
