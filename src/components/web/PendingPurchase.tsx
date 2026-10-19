import { useState } from 'react';
import { money } from '@/lib/domain/money';
import type { Order } from '@/lib/domain/types';
import { sales } from '@/lib/data/supabase/sales';
import { Pill, PillLink } from './ui';

/** Una compra de Mercado Pago que la persona dejó sin pagar y todavía está reservada (sigue ocupando lugar y cupón). */
export const isResumable = (o: Order, now = Date.now()) =>
  o.status === 'pendiente' && o.payMethod === 'mp' && !!o.mpPreferenceId && (!o.reservedUntil || Date.parse(o.reservedUntil) > now);

export const resumeUrl = (o: Order) => `https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=${encodeURIComponent(String(o.mpPreferenceId))}`;

/** "Seguir pagando" retoma el mismo pago; "Cancelar" suelta el lugar y el cupón para poder empezar de nuevo. */
export function PendingPurchase({ order, compact }: { order: Order; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function cancel() {
    setBusy(true); setError('');
    const r = await sales.cancelPendingOrder(order.id);
    if (r.ok) { location.reload(); return; }
    setBusy(false); setError(r.error);
  }
  return (
    <div className={compact ? 'flex flex-col gap-3' : 'flex flex-col gap-3 rounded-[16px] border border-line-strong p-4'} role="group" aria-label="Compra sin terminar">
      {!compact && (
        <p className="text-[15px]"><b>Tenés una compra sin terminar</b> de {money(order.total)}. Podés seguir pagando donde quedaste o cancelarla para empezar de nuevo.</p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <PillLink href={resumeUrl(order)} className="w-full sm:w-auto">Seguir pagando</PillLink>
        <Pill tone="outline" loading={busy} onClick={cancel} className="w-full sm:w-auto">Cancelar y empezar de nuevo</Pill>
      </div>
      {error && <p role="alert" className="text-sm text-bad-ink">{error}</p>}
      <p className="text-xs text-muted">Si ya pagaste, esperá un momento: se confirma solo y te llega el mail.</p>
    </div>
  );
}
