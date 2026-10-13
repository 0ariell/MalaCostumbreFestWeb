import { useState } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { isBlacklisted } from '@/lib/domain/access';
import { dateTime, money } from '@/lib/domain/money';
import type { Order } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, Empty, Modal, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader, nameOf } from './shared';

export default function Compradores() {
  const db = useDB();
  const { can } = useSession();
  const [q, setQ] = useState('');
  const [refund, setRefund] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const term = q.trim().toLowerCase();
  const tickets = db.tickets
    .filter((t) => !term || `${t.holderName} ${t.holderDni} ${t.holderEmail ?? ''} ${t.id} ${t.orderId}`.toLowerCase().includes(term))
    .slice()
    .reverse()
    .slice(0, 80);

  return (
    <>
      <PageHeader eyebrow="Gente" title="Compradores" />
      <Card>
        <input id="cb-q" className="input mb-3" placeholder="Buscar por nombre, DNI, mail, código de entrada u orden" value={q} onChange={(e) => setQ(e.target.value)} />
        {tickets.length ? (
          <TableWrap>
            <thead><tr><th>Titular</th><th>DNI</th><th>Entrada</th><th>Pública</th><th>Estado</th><th>Saldo barra</th><th /></tr></thead>
            <tbody>
              {tickets.map((t) => {
                const order = db.orders.find((o) => o.id === t.orderId)!;
                const wallet = t.walletId ? db.wallets.find((w) => w.id === t.walletId) : undefined;
                const blocked = isBlacklisted(db, t.holderDni);
                return (
                  <tr key={t.id}>
                    <td>{t.holderName}{t.transfers > 0 && <span className="text-xs text-faint"> · transferida</span>}</td>
                    <td className="num text-muted">{t.holderDni}</td>
                    <td>{db.ticketTypes.find((x) => x.id === t.ticketTypeId)?.name} <span className="text-faint">· {db.batches.find((b) => b.id === t.batchId)?.name}</span></td>
                    <td className="text-muted">{t.promoterId ? nameOf(db, t.promoterId) : 'Directo'}</td>
                    <td>{blocked ? <Badge tone="bad">Blacklist</Badge> : t.status === 'usada' ? <Badge tone="ok">Ingresó {t.usedAt && dateTime(t.usedAt)}</Badge> : t.status === 'anulada' ? <Badge tone="bad">Anulada</Badge> : <Badge>Válida</Badge>}</td>
                    <td className="num text-muted">{wallet ? money(wallet.balance) : '—'}</td>
                    <td>
                      <span className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={async () => report(await api.resendTicket(t.id), `Entrada reenviada a ${t.holderEmail ?? t.holderName} (simulado)`)}>Reenviar</Button>
                        {can('buyers.manage') && order.status === 'pagada' && t.status === 'valida' && <Button size="sm" variant="ghost" onClick={() => setRefund(order)}>{order.channel === 'online' ? 'Reembolsar' : 'Anular'}</Button>}
                        {!blocked && t.holderDni !== '—' && <Button size="sm" variant="ghost" onClick={async () => report(await api.blockDni({ dni: t.holderDni, name: t.holderName, reason: 'Bloqueado desde Compradores' }), `${t.holderName} no va a poder entrar`)}>Bloquear</Button>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        ) : <Empty>No encontramos a nadie con “{q}”.</Empty>}
        <p className="mt-2 text-xs text-faint">Mostrando hasta 80 resultados de {db.tickets.length} entradas emitidas.</p>
      </Card>

      <Modal open={!!refund} onClose={() => setRefund(null)} title={refund?.channel === 'online' ? 'Reembolsar compra' : 'Anular venta en efectivo'}>
        {refund && (
          <>
            <p className="text-sm text-muted">
              {refund.buyerName} · {refund.items.map((i) => `${i.quantity}× ${db.ticketTypes.find((t) => t.id === i.ticketTypeId)?.name}`).join(', ')} · <b className="num text-ink">{money(refund.total)}</b>
            </p>
            <p className="text-sm text-muted">
              {refund.channel === 'online'
                ? 'Se devuelve el total por Mercado Pago, se anulan todas las entradas de la compra y se libera el cupo.'
                : 'Se anulan las entradas, se libera el cupo y se descuenta el monto de la caja de la pública.'}{' '}
              Queda registrado en la auditoría.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRefund(null)}>Cancelar</Button>
              <Button variant="danger" loading={busy} onClick={async () => { setBusy(true); const r = await api.refundOrder(refund.id); setBusy(false); if (report(r, 'Listo. Las entradas quedaron anuladas.')) setRefund(null); }}>
                Confirmar {refund.channel === 'online' ? 'reembolso' : 'anulación'}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
