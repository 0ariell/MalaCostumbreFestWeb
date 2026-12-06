import { useMemo, useState } from 'react';
import { asDB, useRefs } from '@/lib/data/refs';
import { batchesOf, soldPrice, typesSorted } from '@/lib/domain/batches';
import { ErrorState } from '@/components/ui/DataState';
import { Badge, EmptyState, Field, ListBox, Modal, Stat, StatGrid } from '@/components/ui/primitives';
import { SectionSkeleton } from './shared';
import { useOutsideSales } from '../useOutsideSales';
import { money, dateTime } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { transactions } from '@/lib/data/supabase/transactions';
import { report } from '@/components/ui/toast';
import type { OutsideSale } from '@/lib/domain/transactions';
import type { TicketType } from '@/lib/domain/types';

/** El cobro registrado es independiente del precio del catálogo y de las ventas web. */
export function OutsideSales() {
  // Las mesas y sus precios salen de los datos básicos compartidos (F5.4), no de "toda la base".
  const refs = useRefs();
  const db = useMemo(() => (refs.data ? asDB(refs.data) : null), [refs.data]);
  const sales = useOutsideSales();
  const byType = new Map(sales.rows.map(s => [s.ticketTypeId, s]));
  const tables = (db ? typesSorted(db) : []).filter(t => t.soldOutside || byType.has(t.id));
  const [selected, setSelected] = useState<TicketType | null>(null);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<OutsideSale['method']>('otro');
  const [busy, setBusy] = useState(false);
  function edit(t: TicketType) {
    setSelected(t); setAmount(byType.get(t.id)?.amount ?? (db ? soldPrice(batchesOf(db, t.id)) : undefined) ?? 0);
    setMethod(byType.get(t.id)?.method ?? 'otro');
  }
  async function save() {
    if (!selected) return;
    if (!Number.isInteger(amount) || amount <= 0) { report({ ok: false, error: 'Ingresá el importe que ya cobraron.' }, ''); return; }
    setBusy(true);
    const r = await transactions.recordOutsideSale(selected.id, amount, method);
    setBusy(false);
    if (report(r, 'Cobro registrado. Ya suma en el total del inicio.')) { setSelected(null); await sales.reload(); }
  }
  if (!refs.data && refs.error) return <ErrorState title="No pudimos comprobar las ventas por fuera." message={refs.error} retry={() => void refs.refetch()} />;
  if (sales.error) return <ErrorState title="No pudimos cargar los cobros por fuera." message={sales.error} retry={() => void sales.reload()} />;
  if (!refs.data || !sales.ready) return <SectionSkeleton />;
  return <section aria-label="Ventas por fuera" className="flex flex-col gap-5">
    <StatGrid>
      <Stat label="Mesas vendidas por fuera" value={tables.length} sub="Estado actual de las mesas" />
      <Stat label="Cobrado por fuera" value={money(sales.rows.reduce((sum, s) => sum + s.amount, 0))} sub="Incluido en el total del inicio" />
    </StatGrid>
    <p className="max-w-prose text-sm text-muted">Registrá el importe que ya recibieron por cada mesa. Los cobros registrados se suman al total del inicio; cambiar el precio del catálogo no modifica lo cobrado.</p>
    {tables.length ? <ListBox><ul className="divide-y divide-line">
      {tables.map(t => <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div className="min-w-0 break-words"><p className="font-semibold">{t.name}</p><p className="mt-1 text-sm text-muted">{t.peoplePerUnit} personas · {byType.has(t.id) ? `${money(byType.get(t.id)!.amount)} · ${byType.get(t.id)!.method === 'otro' ? 'Otro' : byType.get(t.id)!.method === 'efectivo' ? 'Efectivo' : 'Transferencia'}` : 'Importe sin registrar'}{t.archivedAt ? ' · Archivada' : ''}</p>{byType.has(t.id) && <p className="mt-1 text-sm text-muted">Registrado {dateTime(byType.get(t.id)!.at)}</p>}</div>
        <div className="flex flex-wrap items-center gap-3"><Badge tone="ok">Vendida por fuera</Badge><Button size="sm" variant="secondary" onClick={() => edit(t)}>{byType.has(t.id) ? 'Editar cobro' : 'Registrar cobro'}</Button></div>
      </li>)}
    </ul></ListBox> : <EmptyState title="Todavía no hay ventas por fuera">Marcá la mesa como vendida desde Precios y entradas cuando la vendas por otro medio.</EmptyState>}
    <a href="/panel/entradas" className="self-start text-sm font-semibold underline underline-offset-4 hover:text-chrome">Ir a Precios y entradas</a>
    <Modal open={selected !== null} onClose={() => { if (!busy) setSelected(null); }} title={`${selected?.name ?? 'Mesa'}: registrar cobro`}>
      <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void save(); }}>
        <p className="text-sm text-muted">Confirmá cuánto recibieron. Ese importe quedará guardado y se sumará al total recaudado.</p>
        <Field label="Importe cobrado"><MoneyInput id="outside-amount" className="input num" value={amount} onChange={e => setAmount(Number(e.target.value))} /></Field>
        <Field label="Medio de pago"><select id="outside-method" className="input" value={method} onChange={e => setMethod(e.target.value as OutsideSale['method'])}><option value="otro">Otro</option><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={busy} onClick={() => setSelected(null)}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>Guardar cobro</Button></div>
      </form>
    </Modal>
  </section>;
}
