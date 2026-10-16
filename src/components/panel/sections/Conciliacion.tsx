import { useState } from 'react';
import { payments, type Reconciliation } from '@/lib/data/supabase/payments';
import { money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, ListRow } from '@/components/ui/primitives';
import { recordError } from '@/lib/errorLog';

const KIND: Record<Reconciliation['issues'][number]['kind'], string> = {
  pago_sin_entrada: 'Pago sin entrada', entrada_sin_pago: 'Entrada sin pago', devuelto_en_mp: 'Devuelto en MP', monto_distinto: 'Monto distinto',
};

/** Conciliación con Mercado Pago (plan 13 · C.5): mismos números de los dos lados o la lista de qué revisar. */
export function ConciliacionCard() {
  const [r, setR] = useState<Reconciliation | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true); setError('');
    const res = await payments.reconcileMp();
    setBusy(false);
    if (res.ok) setR(res.value); else { recordError(res.error, { area: 'Conciliación online', source: 'Mercado Pago' }); setError(res.error); }
  }
  return (
    <Card className="mt-6">
      <CardTitle right={<Button size="sm" loading={busy} onClick={run}>{r ? 'Volver a conciliar' : 'Conciliar con Mercado Pago'}</Button>}>Conciliación online</CardTitle>
      {!r && !error && <p className="text-sm text-muted">Compara los pagos aprobados en Mercado Pago (últimos 60 días) con las compras online pagadas. No cambia nada.</p>}
      {error && <p role="alert" className="text-sm text-bad-ink">{error}</p>}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><div className="text-muted">Mercado Pago</div><div className="num text-lg font-semibold">{money(r.mp.total)}</div><div className="text-xs text-faint">{r.mp.approved} pagos · comisión MP {money(r.mp.fees)}</div></div>
            <div><div className="text-muted">Sistema</div><div className="num text-lg font-semibold">{money(r.ours.total)}</div><div className="text-xs text-faint">{r.ours.paid} compras pagadas</div></div>
          </div>
          {r.issues.length === 0
            ? <p className="mt-3 rounded-[var(--radius-ctl)] bg-ok-soft px-3 py-2 text-sm font-semibold text-ok-ink">Cuadra: no hay diferencias.</p>
            : (
              <div className="mt-3">
                <p className="mb-1 text-sm font-semibold">{r.issues.length} {r.issues.length === 1 ? 'diferencia' : 'diferencias'} para revisar</p>
                {r.issues.map((i, n) => (
                  <ListRow key={n}>
                    <span className="min-w-0"><b className="font-medium">{KIND[i.kind]}</b>{i.buyer ? ` · ${i.buyer}` : ''}<span className="block text-xs text-muted">{i.detail}{i.paymentId ? ` · pago ${i.paymentId}` : ''}</span></span>
                    <span className="num text-sm">{money(i.mp ?? i.total ?? 0)}</span>
                  </ListRow>
                ))}
              </div>
            )}
        </>
      )}
    </Card>
  );
}
