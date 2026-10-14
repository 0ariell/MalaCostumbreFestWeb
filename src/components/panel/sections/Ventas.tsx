import { useDeferredValue, useMemo, useState } from 'react';
import { useDB, useSession } from '@/lib/data';
import { useUrlParam } from '@/lib/hooks/navigation';
import { dateTime, money } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Badge, Empty, Stat, StatGrid } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';

import { Button } from '@/components/ui/Button';
import { PageHeader, useScope, nameOf } from './shared';
import { ConciliacionCard } from './Conciliacion';
import { PendingTransfers } from './Transferencias';

const PAGE = 30;

export default function Ventas() {
  const db = useDB();
  const scope = useScope();
  const { can } = useSession();
  // Búsqueda y filtros en la dirección: sobreviven a volver, recargar y se pueden compartir.
  const [q, setQ] = useUrlParam('q');
  const [channel, setChannel] = useUrlParam('canal');
  const [type, setType] = useUrlParam('entrada');
  const [promoter, setPromoter] = useUrlParam('publica');
  const term = useDeferredValue(q);
  const [showFilters, setShowFilters] = useState(() => !!(channel || type || promoter));
  const [limit, setLimit] = useState(PAGE);
  const activeFilters = [channel, type, promoter].filter(Boolean).length;

  const visible = useMemo(
    () => db.orders.filter((o) => o.status !== 'pendiente' && (scope.all || (o.promoterId && scope.promoterIds.has(o.promoterId)))),
    [db, scope],
  );
  const rows = visible
    .filter((o) => !channel || o.channel === channel)
    .filter((o) => !type || o.items.some((i) => i.ticketTypeId === type))
    .filter((o) => !promoter || (promoter === '-' ? !o.promoterId : o.promoterId === promoter))
    .filter((o) => !term || `${o.buyerName} ${o.buyerDni} ${o.buyerEmail} ${o.id}`.toLowerCase().includes(term.toLowerCase()))
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
      <PageHeader title={scope.all ? 'Ventas' : scope.promoterIds.size > 1 ? 'Ventas de tu equipo' : 'Tus ventas'}>
        <Button size="sm" onClick={exportCsv}>Exportar CSV</Button>
      </PageHeader>
      <PendingTransfers />
      <StatGrid>
        <Stat label="Compras" value={paid.length} />
        <Stat label="Recaudación" value={money(paid.reduce((a, o) => a + o.total, 0))} />
        <Stat label="Mercado Pago" value={money(paid.filter((o) => o.channel === 'online' && (o.payMethod ?? 'mp') === 'mp').reduce((a, o) => a + o.total, 0))} />
        <Stat label="Transferencia" value={money(paid.filter((o) => o.payMethod === 'transferencia').reduce((a, o) => a + o.total, 0))} />
      </StatGrid>

      <div className="mt-6 flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar</span>
          <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input id="vt-q" className="input pl-10" placeholder="Buscar por nombre, DNI o mail" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
        </label>
        <Button onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
          <Icon name="filter" size={18} />Filtros{activeFilters ? ` (${activeFilters})` : ''}
        </Button>
      </div>
      {showFilters && (
        <div className="mt-2 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))]">
          <select id="vt-ch" className="input" value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Canal">
            <option value="">Todos los canales</option><option value="online">Online</option><option value="efectivo">Efectivo</option>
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
      )}

      <p className="mt-4 mb-1 text-sm text-muted">{rows.length} {rows.length === 1 ? 'compra' : 'compras'}</p>
      {rows.length ? (
        <ul className="border-t border-line">
          {rows.slice(0, limit).map((o) => (
            <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 border-b border-line py-3 md:grid-cols-[9rem_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_7rem] md:items-center">
              <span className="num order-3 text-xs text-faint md:order-none md:text-sm md:text-muted">{dateTime(o.createdAt)}</span>
              <span className="min-w-0 truncate font-medium md:font-normal">{o.buyerName}</span>
              <span className="order-4 min-w-0 truncate text-right text-xs text-muted md:order-none md:text-left md:text-sm">{o.items.map((i) => `${i.quantity}× ${typeName(i.ticketTypeId)}`).join(', ')}</span>
              <span className="hidden min-w-0 truncate text-sm text-muted md:block">{o.promoterId ? nameOf(db, o.promoterId) : 'Directo'}</span>
              <span className="num order-2 text-right md:order-none">
                {money(o.total)}
                <span className="ml-2 inline-flex">{o.status !== 'pagada' ? <Badge tone="bad">{o.status}</Badge> : o.channel === 'efectivo' ? <Badge tone="warn">efvo.</Badge> : null}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <Empty>No hay ventas con esos filtros.</Empty>}
      {rows.length > limit && (
        <div className="mt-4 text-center"><Button onClick={() => setLimit((l) => l + PAGE)}>Ver {Math.min(PAGE, rows.length - limit)} más</Button></div>
      )}
      {can('config.edit') && <ConciliacionCard />}
    </>
  );
}

