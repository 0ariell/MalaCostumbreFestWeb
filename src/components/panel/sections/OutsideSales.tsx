import { useSyncExternalStore } from 'react';
import { useDB } from '@/lib/data';
import { remoteStore } from '@/lib/data/supabase/store';
import { typesSorted } from '@/lib/domain/batches';
import { ErrorState } from '@/components/ui/DataState';
import { Badge, EmptyState, ListBox, Stat, StatGrid } from '@/components/ui/primitives';
import { SectionSkeleton } from './shared';

/** La marca externa tiene inventario, pero no tiene importe ni fecha de cobro registrados. */
export function OutsideSales() {
  const db = useDB();
  const load = useSyncExternalStore(remoteStore.subscribe, remoteStore.status, remoteStore.status);
  const tables = typesSorted(db).filter(t => t.soldOutside);
  if (load.error) return <ErrorState title="No pudimos comprobar las ventas por fuera." message={load.error} retry={() => void remoteStore.sync()} />;
  if (!load.ready) return <SectionSkeleton />;
  return <section aria-label="Ventas por fuera" className="flex flex-col gap-5">
    <StatGrid>
      <Stat label="Mesas vendidas por fuera" value={tables.length} sub="Estado actual de las mesas" />
      <Stat label="Lugares de esas mesas" value={tables.reduce((sum, t) => sum + t.peoplePerUnit, 0)} sub="Capacidad de las mesas marcadas" />
    </StatGrid>
    <p className="max-w-prose text-sm text-muted">Estas mesas se vendieron por fuera de la web y tienen la compra bloqueada. El importe cobrado no está registrado y no se suma a la recaudación del sistema.</p>
    {tables.length ? <ListBox><ul className="divide-y divide-line">
      {tables.map(t => <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div className="min-w-0 break-words"><p className="font-semibold">{t.name}</p><p className="mt-1 text-sm text-muted">{t.peoplePerUnit} personas · Importe sin registrar{t.archivedAt ? ' · Archivada' : ''}</p></div>
        <Badge tone="ok">Vendida por fuera</Badge>
      </li>)}
    </ul></ListBox> : <EmptyState title="Todavía no hay ventas por fuera">Marcá la mesa como vendida desde Precios y entradas cuando la vendas por otro medio.</EmptyState>}
    <a href="/panel/entradas" className="self-start text-sm font-semibold underline underline-offset-4 hover:text-chrome">Ir a Precios y entradas</a>
  </section>;
}
