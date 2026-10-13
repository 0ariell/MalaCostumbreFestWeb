import { useMemo, useState } from 'react';
import { useDB } from '@/lib/data';
import { dateTime, money } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Badge, Card, Empty, Stat, StatGrid, TableWrap } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { PageHeader, useScope, nameOf } from './shared';

export default function Ventas() {
  const db = useDB();
  const scope = useScope();
  const [q, setQ] = useState('');
  const [channel, setChannel] = useState('');
  const [type, setType] = useState('');
  const [promoter, setPromoter] = useState('');

  const visible = useMemo(
    () => db.orders.filter((o) => o.status !== 'pendiente' && (scope.all || (o.promoterId && scope.promoterIds.has(o.promoterId)))),
    [db, scope],
  );
  const rows = visible
    .filter((o) => !channel || o.channel === channel)
    .filter((o) => !type || o.items.some((i) => i.ticketTypeId === type))
    .filter((o) => !promoter || (promoter === '-' ? !o.promoterId : o.promoterId === promoter))
    .filter((o) => !q || `${o.buyerName} ${o.buyerDni} ${o.buyerEmail} ${o.id}`.toLowerCase().includes(q.toLowerCase()))
    .slice()
    .reverse();
  const paid = rows.filter((o) => o.status === 'pagada');
  const typeName = (id: string) => db.ticketTypes.find((t) => t.id === id)?.name ?? '';

  function exportCsv() {
    downloadCsv('ventas-mala-costumbre.csv', [
      ['Fecha', 'Orden', 'Comprador', 'DNI', 'Mail', 'Entradas', 'Pública', 'Canal', 'Total', 'Estado'],
      ...rows.map((o) => [dateTime(o.createdAt), o.id, o.buyerName, o.buyerDni, o.buyerEmail, o.items.map((i) => `${i.quantity}x ${typeName(i.ticketTypeId)}`).join(' + '), nameOf(db, o.promoterId), o.channel, o.total, o.status]),
    ]);
  }

  return (
    <>
      <PageHeader eyebrow="Operación" title={scope.all ? 'Ventas' : scope.promoterIds.size > 1 ? 'Ventas de tu equipo' : 'Tus ventas'}>
        <Button size="sm" onClick={exportCsv}>Exportar CSV</Button>
      </PageHeader>
      <StatGrid>
        <Stat label="Compras" value={paid.length} />
        <Stat label="Recaudación" value={money(paid.reduce((a, o) => a + o.total, 0))} />
        <Stat label="Online" value={money(paid.filter((o) => o.channel === 'online').reduce((a, o) => a + o.total, 0))} />
        <Stat label="Efectivo" value={money(paid.filter((o) => o.channel === 'efectivo').reduce((a, o) => a + o.total, 0))} />
      </StatGrid>
      <Card className="mt-4">
        <div className="mb-3 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))]">
          <input id="vt-q" className="input" placeholder="Buscar comprador, DNI, mail u orden" value={q} onChange={(e) => setQ(e.target.value)} />
          <select id="vt-ch" className="input" value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Canal">
            <option value="">Todos los canales</option><option value="online">Online</option><option value="efectivo">Efectivo</option><option value="puerta">Puerta</option>
          </select>
          <select id="vt-type" className="input" value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo de entrada">
            <option value="">Todas las entradas</option>
            {db.ticketTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {scope.promoterIds.size > 1 && (
            <select id="vt-pr" className="input" value={promoter} onChange={(e) => setPromoter(e.target.value)} aria-label="Pública">
              <option value="">Todas las públicas</option>
              {scope.all && <option value="-">Directo (sin pública)</option>}
              {[...scope.promoterIds].map((id) => <option key={id} value={id}>{nameOf(db, id)}</option>)}
            </select>
          )}
        </div>
        {rows.length ? (
          <TableWrap>
            <thead><tr><th>Fecha</th><th>Comprador</th><th>Entradas</th><th>Pública</th><th>Canal</th><th className="text-right">Total</th><th>Estado</th></tr></thead>
            <tbody>
              {rows.slice(0, 150).map((o) => (
                <tr key={o.id}>
                  <td className="num text-muted">{dateTime(o.createdAt)}</td>
                  <td>{o.buyerName} <span className="num text-xs text-faint">{o.buyerDni}</span></td>
                  <td>{o.items.map((i) => `${i.quantity}× ${typeName(i.ticketTypeId)}`).join(', ')}{o.couponCode && <span className="text-xs text-faint"> · {o.couponCode}</span>}</td>
                  <td className="text-muted">{o.promoterId ? nameOf(db, o.promoterId) : 'Directo'}</td>
                  <td>{o.channel === 'online' ? <Badge tone="vio">Online</Badge> : <Badge tone="warn">Efectivo</Badge>}</td>
                  <td className="num text-right">{money(o.total)}</td>
                  <td><Badge tone={o.status === 'pagada' ? 'ok' : o.status === 'reembolsada' || o.status === 'anulada' ? 'bad' : 'neutral'}>{o.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : <Empty>No hay ventas con esos filtros.</Empty>}
        {rows.length > 150 && <p className="mt-2 text-xs text-faint">Mostrando 150 de {rows.length}. Exportá el CSV para ver todo.</p>}
      </Card>
    </>
  );
}
