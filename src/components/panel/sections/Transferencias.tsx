import { useConfirm } from '@/components/ui/useConfirm';
import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/lib/data';
import { invalidate, useQuery } from '@/lib/data/query';
import { salesPage } from '@/lib/data/supabase/salesPage';
import { ok } from '@/lib/domain/types';
import { ErrorState } from '@/components/ui/DataState';
import { sales, type TransferSuggestion } from '@/lib/data/supabase/sales';
import { useLiveRefresh } from '@/lib/realtime/changes';
import { dateTime, money, time } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, ListRow } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { BulkBar, runBulk, SelectAll, SelectBox, useSelection } from '../Bulk';

/**
 * Plan 14 · N1.3: transferencias por confirmar. Las que llegan desde una cuenta de Mercado Pago con el DNI (o el mail)
 * de quien compró se confirman solas. Para el resto, al lado de cada compra se sugiere el pago de Mercado Pago
 * del mismo monto que llegó más cerca en hora; el dueño lo mira y confirma: ahí se emiten las entradas.
 */
export function PendingTransfers({ compact = false }: { compact?: boolean }) {
  const { can } = useSession();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  // Las pendientes las trae la base (`sales_page`); son pocas: se piden todas y se dejan las de transferencia.
  const pending = useQuery(can('config.edit') ? 'transferencias' : null, async (signal) => {
    const r = await salesPage({ promoters: null, status: 'pendientes', owner: true, type: '', promoter: '', q: '' }, 500, null, signal);
    return r.ok ? ok(r.value.rows) : r;
  }, { tables: ['orders'], fallbackMs: 60_000 });
  const items = (pending.data ?? [])
    .filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia')
    .sort((a, b) => Number(!!b.transferReportedAt) - Number(!!a.transferReportedAt) || a.createdAt.localeCompare(b.createdAt));
  const sel = useSelection(compact ? [] : items.map((o) => o.id));
  const [hints, setHints] = useState<Record<string, TransferSuggestion>>({});
  const owner = can('config.edit') && !compact && items.length > 0;
  const loadHints = useCallback(async () => {
    if (!owner) return;
    const r = await sales.transferSuggestions();
    if (r.ok) setHints(Object.fromEntries(r.value.map((h) => [h.orderId, h])));
  }, [owner]);
  useEffect(() => { void loadHints(); }, [loadHints, items.length]);
  useLiveRefresh(['mp_payments', 'orders'], () => { void loadHints(); }, 60_000);
  if (!can('config.edit')) return null;
  if (!pending.data && pending.error) return <ErrorState title="No pudimos revisar las transferencias por confirmar." message={pending.error} retry={() => void pending.refetch()} />;
  if (!items.length) return null;

  if (compact) return (
    <Card className="border-warn/50">
      <CardTitle right={<Badge tone="warn">{items.length}</Badge>}>Transferencias por confirmar</CardTitle>
      <p className="text-sm text-muted">Hay pagos pendientes de revisar en el banco.</p>
      <a className="mt-2 inline-flex min-h-10 items-center font-semibold text-chrome underline underline-offset-4" href="/panel/ventas">Ver y gestionar</a>
    </Card>
  );

  async function act(id: string, ok: boolean, who: string) {
    const asked = ok
      ? await confirm({ title: '¿Ya viste la plata?', text: `Se emiten las entradas de ${who} y se las mandamos por mail.`, ok: 'Sí, confirmar' })
      : await confirm({ title: '¿Rechazar la transferencia?', text: `Se rechaza la transferencia de ${who} y se libera el lugar.`, ok: 'Rechazar', danger: true });
    if (!asked) return;
    setBusy(id);
    const r = ok ? await sales.confirmTransfer(id) : await sales.rejectTransfer(id);
    setBusy(null);
    void invalidate('transferencias'); void invalidate('ventas|');
    report(r, ok ? `Confirmada: ${who} ya tiene sus entradas.` : 'Rechazada: el lugar se liberó.');
  }

  async function actMany(ok: boolean) {
    const picked = items.filter((o) => sel.has(o.id));
    const total = picked.reduce((a, o) => a + o.total, 0);
    const asked = ok
      ? await confirm({ title: `¿Ya viste la plata de las ${picked.length}?`, text: `Suman ${money(total)}: ${picked.map((o) => `${o.buyerName} (${o.shortCode})`).join(', ')}. Se emiten sus entradas y se las mandamos por mail.`, ok: `Confirmar ${picked.length}` })
      : await confirm({ title: `¿Rechazar ${picked.length} transferencias?`, text: `${picked.map((o) => o.buyerName).join(', ')}. Se liberan sus lugares.`, ok: 'Rechazar', danger: true });
    if (!asked) return;
    setBusy('varias');
    const n = await runBulk(picked, (o) => ok ? sales.confirmTransfer(o.id) : sales.rejectTransfer(o.id), (o) => o.buyerName, ok ? 'Confirmadas: ya tienen sus entradas' : 'Rechazadas: los lugares se liberaron');
    setBusy(null);
    void invalidate('transferencias'); void invalidate('ventas|');
    if (n) sel.clear();
  }

  return (
    <Card className="border-warn/50">
      <CardTitle right={<Badge tone="warn">{items.length}</Badge>}>Transferencias por confirmar</CardTitle>
      <p className="mb-2 text-sm text-muted">Las que llegan desde una cuenta de Mercado Pago con el DNI de quien compró se confirman solas en pocos minutos. Para las demás, te mostramos el pago más probable: revisalo y confirmá.</p>
      <SelectAll sel={sel} noun="transferencias" />
      {items.map((o) => (
        <ListRow key={o.id}>
          {items.length > 1 && <SelectBox checked={sel.has(o.id)} onChange={() => sel.toggle(o.id)} label={`Seleccionar la transferencia de ${o.buyerName}`} />}
          <span className="mr-auto min-w-0">
            <b className="font-medium">{o.buyerName}</b> · <span className="code">{o.shortCode}</span> · <b className="num">{money(o.total)}</b>
            <span className="block text-xs text-muted">
              {o.transferReportedAt ? `Avisó que transfirió ${dateTime(o.transferReportedAt)}` : `Sin aviso todavía${o.reservedUntil ? ` · reserva hasta ${dateTime(o.reservedUntil)}` : ''}`}
            </span>
            {hints[o.id] ? (
              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <Badge tone={hints[o.id].sameDni ? 'ok' : 'vio'}>{hints[o.id].sameDni ? 'Coincide el DNI' : 'Posible pago'}</Badge>
                <span className="text-muted">Llegaron <b className="num text-ink">{money(hints[o.id].amount)}</b> a las {time(hints[o.id].at)} {hints[o.id].from === 'banco' ? 'desde un banco (Mercado Pago no informa quién)' : 'desde una cuenta de Mercado Pago'}</span>
              </span>
            ) : <span className="mt-1 block text-xs text-faint">Todavía no llegó ninguna transferencia de {money(o.total)} después de esta compra.</span>}
          </span>
          <span className="flex flex-wrap gap-3">
            <Button variant="primary" loading={busy === o.id} disabled={!!busy} onClick={() => act(o.id, true, o.buyerName)}>Confirmar {money(o.total)}</Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => act(o.id, false, o.buyerName)}>Rechazar</Button>
          </span>
        </ListRow>
      ))}
      <BulkBar sel={sel} noun="transferencias">
        <Button size="sm" variant="primary" loading={busy === 'varias'} disabled={!!busy} onClick={() => actMany(true)}>Confirmar</Button>
        <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => actMany(false)}>Rechazar</Button>
      </BulkBar>
      {dialog}
    </Card>
  );
}
