import { useConfirm } from '@/components/ui/useConfirm';
import { useState } from 'react';
import { useDB, useSession } from '@/lib/data';
import { sales } from '@/lib/data/supabase/sales';
import { dateTime, money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, ListRow } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';

/**
 * Plan 14 · N1.3: transferencias por confirmar. Un dueño mira el banco, busca el código
 * (MC-12345) en el concepto y confirma: ahí se emiten las entradas.
 */
export function PendingTransfers({ compact = false }: { compact?: boolean }) {
  const db = useDB();
  const { can } = useSession();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  if (!can('config.edit')) return null;
  const items = db.orders
    .filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia')
    .sort((a, b) => Number(!!b.transferReportedAt) - Number(!!a.transferReportedAt) || a.createdAt.localeCompare(b.createdAt));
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

  return (
    <Card className="border-warn/50">
      <CardTitle right={<Badge tone="warn">{items.length}</Badge>}>Transferencias por confirmar</CardTitle>
      <p className="mb-2 text-sm text-muted">Buscá el código en el concepto de la transferencia y confirmá cuando veas la plata. Arriba, las que el comprador ya avisó.</p>
      {items.map((o) => (
        <ListRow key={o.id}>
          <span className="min-w-0">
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
      {dialog}
    </Card>
  );
}
