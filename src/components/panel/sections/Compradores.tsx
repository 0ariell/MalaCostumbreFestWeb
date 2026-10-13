import { useCallback, useDeferredValue, useEffect, useState } from 'react';
import { useUrlParam } from '@/lib/hooks/navigation';
import { api, useDB, useSession } from '@/lib/data';
import type { RefundPending } from '@/lib/data/api';
import { isBlacklisted } from '@/lib/domain/access';
import { dateTime, money } from '@/lib/domain/money';
import type { Order } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, Empty, Modal } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader, nameOf } from './shared';

export default function Compradores() {
  const db = useDB();
  const { can } = useSession();
  const [q, setQ] = useUrlParam('q');
  const [refund, setRefund] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  // La búsqueda no traba el teclado: filtra con el valor diferido.
  const term = useDeferredValue(q).trim().toLowerCase();
  const tickets = db.tickets
    .filter((t) => !term || `${t.holderName} ${t.holderDni} ${t.holderEmail ?? ''} ${t.id} ${t.orderId}`.toLowerCase().includes(term))
    .slice()
    .reverse()
    .slice(0, 80);

  return (
    <>
      <PageHeader title="Compradores" />
      {can('buyers.manage') && <PendingRefunds />}
      <Card>
        <input id="cb-q" className="input mb-3" placeholder="Buscar por nombre, DNI, mail, código de entrada u orden" value={q} onChange={(e) => setQ(e.target.value)} />
        {tickets.length ? (
          <ul className="border-t border-line">
            {tickets.map((t) => {
              const order = db.orders.find((o) => o.id === t.orderId);
              const wallet = t.walletId ? db.wallets.find((w) => w.id === t.walletId) : undefined;
              const blocked = isBlacklisted(db, t.holderDni);
              return (
                <li key={t.id} className="grid gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_auto] md:items-center">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.holderName}{t.transfers > 0 && <span className="text-xs font-normal text-faint"> · transferida</span>}</p>
                    <p className="num text-sm text-muted">DNI {t.holderDni}</p>
                  </div>
                  <p className="min-w-0 text-sm">{db.ticketTypes.find((x) => x.id === t.ticketTypeId)?.name} <span className="text-faint">· {db.batches.find((b) => b.id === t.batchId)?.name}</span>
                    <span className="block text-muted">{t.promoterId ? nameOf(db, t.promoterId) : 'Directo'}{wallet ? <> · saldo <span className="num">{money(wallet.balance)}</span></> : null}</span>
                  </p>
                  <div>{blocked ? <Badge tone="bad">Bloqueado</Badge> : t.status === 'usada' ? <Badge tone="ok">Ingresó {t.usedAt && dateTime(t.usedAt)}</Badge> : t.status === 'anulada' ? <Badge tone="bad">Anulada</Badge> : <Badge>Válida</Badge>}</div>
                  <div className="flex flex-wrap justify-start gap-1 md:justify-end">
                    {can('buyers.manage') && order?.status === 'pagada' && t.status === 'valida' && <Button size="sm" variant="ghost" onClick={() => setRefund(order)}>{order.channel === 'online' ? 'Reembolsar' : 'Anular'}</Button>}
                    {!blocked && t.holderDni !== '—' && <Button size="sm" variant="ghost" onClick={async () => report(await api.blockDni({ dni: t.holderDni, name: t.holderName, reason: 'Bloqueado desde Compradores' }), `${t.holderName} no va a poder entrar`)}>Bloquear</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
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
                ? 'Mercado Pago le devuelve el total al comprador por el mismo medio con el que pagó (en tarjeta puede tardar uno o dos resúmenes). Se anulan todas las entradas de la compra y se libera el cupo.'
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

/** Pagos que entraron sin entrada: pagó cuando la reserva ya había vencido y no quedaba cupo, o el monto no coincidía. */
function PendingRefunds() {
  const [items, setItems] = useState<RefundPending[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await api.refundsPending(); if (r.ok) setItems(r.value); }, []);
  useEffect(() => { void load(); }, [load]);
  if (!items.length) return null;
  return (
    <div role="alert" className="mb-6 rounded-[var(--radius-box)] border border-bad/40 bg-bad/8 px-4 py-3">
      <p className="font-semibold">{items.length === 1 ? 'Hay 1 pago para devolver' : `Hay ${items.length} pagos para devolver`}</p>
      <p className="mt-1 text-sm text-muted">Entró la plata pero no se emitió la entrada. Devolvelo cuanto antes: el comprador ya pagó.</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {items.map((p) => (
          <li key={p.paymentId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">
              <b className="font-medium">{p.buyerName}</b> · <span className="num">{money(p.amount)}</span>
              <span className="block text-xs text-muted">
                {p.reason === 'sin_cupo' ? 'Pagó con la reserva vencida y ya no quedaba lugar' : 'Pagó un monto distinto al de la compra'} · {dateTime(p.at)} · pago {p.paymentId}
              </span>
            </span>
            <Button size="sm" variant="danger" loading={busy === p.paymentId} disabled={!!busy}
              onClick={async () => { setBusy(p.paymentId); const r = await api.refundOrder(p.orderId, p.paymentId); setBusy(null); if (report(r, `Listo. Se le devolvieron ${money(p.amount)} a ${p.buyerName}.`)) void load(); }}>
              Devolver
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
