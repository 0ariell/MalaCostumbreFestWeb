import { useConfirm } from '@/components/ui/useConfirm';
import { useState } from 'react';
import { useDB, useSession } from '@/lib/data';
import { sales } from '@/lib/data/supabase/sales';
import { dateTime, money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, ListRow } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { BulkBar, runBulk, SelectAll, SelectBox, useSelection } from '../Bulk';

/**
 * Plan 14 · N1.3: transferencias por confirmar. Un dueño mira el banco, busca el código
 * (MC-12345) en el concepto y confirma: ahí se emiten las entradas.
 */
export function PendingTransfers({ compact = false }: { compact?: boolean }) {
  const db = useDB();
  const { can } = useSession();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const items = db.orders
    .filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia')
    .sort((a, b) => Number(!!b.transferReportedAt) - Number(!!a.transferReportedAt) || a.createdAt.localeCompare(b.createdAt));
  const sel = useSelection(compact ? [] : items.map((o) => o.id));
  if (!can('config.edit')) return null;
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
    if (n) sel.clear();
  }

  return (
    <Card className="border-warn/50">
      <CardTitle right={<Badge tone="warn">{items.length}</Badge>}>Transferencias por confirmar</CardTitle>
      <p className="mb-2 text-sm text-muted">Buscá el código en el concepto de la transferencia y confirmá cuando veas la plata. Arriba, las que el comprador ya avisó.</p>
      <SelectAll sel={sel} noun="transferencias" />
      {items.map((o) => (
        <ListRow key={o.id}>
          {items.length > 1 && <SelectBox checked={sel.has(o.id)} onChange={() => sel.toggle(o.id)} label={`Seleccionar la transferencia de ${o.buyerName}`} />}
          <span className="mr-auto min-w-0">
            <b className="font-medium">{o.buyerName}</b> · <span className="code">{o.shortCode}</span> · <b className="num">{money(o.total)}</b>
            <span className="block text-xs text-muted">
              {o.transferReportedAt ? `Avisó que transfirió ${dateTime(o.transferReportedAt)}` : `Sin aviso todavía${o.reservedUntil ? ` · reserva hasta ${dateTime(o.reservedUntil)}` : ''}`}
            </span>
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
