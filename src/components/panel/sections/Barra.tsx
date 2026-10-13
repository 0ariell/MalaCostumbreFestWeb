import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import { money } from '@/lib/domain/money';
import type { BarProduct } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field, Stat, StatGrid, TableWrap, EmptyState } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { useDraft } from '../useDraft';
import { ConfirmButton } from '../ConfirmButton';

export default function Barra() {
  const db = useDB();
  const sold = db.wallets.reduce((a, w) => a + w.initial, 0);
  const used = db.wallets.reduce((a, w) => a + w.initial - w.balance, 0);
  const extra = db.barSales.reduce((a, s) => a + s.paidExtra, 0);
  const units = new Map<string, number>();
  db.barSales.forEach((s) => s.items.forEach((i) => units.set(i.productId, (units.get(i.productId) ?? 0) + i.quantity)));
  return (
    <>
      <PageHeader title="Precios de la barra" />
      <NewProduct />
      <StatGrid>
        <Stat label="Crédito vendido con entradas" value={money(sold)} sub={`${db.wallets.length} billeteras`} />
        <Stat label="Crédito consumido" value={money(used)} />
        <Stat label="Crédito sin usar" value={money(sold - used)} sub="Al cerrar la fiesta queda para la producción" />
        <Stat label="Cobrado aparte en barra" value={money(extra)} sub={`${db.barSales.length} ventas`} />
      </StatGrid>
      {db.products.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="Todavía no hay carta">
            Cargá los tragos, cervezas y botellas con su precio arriba. La necesitás si venden entradas con saldo de barra o cobran la barra con el sistema.
          </EmptyState>
        </div>
      ) : (
      <Card className="mt-4">
        <CardTitle>Carta</CardTitle>
        <TableWrap>
          <thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th className="text-right">Vendidos</th><th>Disponible</th><th /></tr></thead>
          <tbody>{db.products.map((p) => <ProductRow key={p.id} p={p} sold={units.get(p.id) ?? 0} />)}</tbody>
        </TableWrap>
      </Card>
      )}
    </>
  );
}

function ProductRow({ p, sold }: { p: BarProduct; sold: number }) {
  const d = useDraft({ price: p.price });
  const price = d.draft.price;
  const [busy, setBusy] = useState(false);
  return (
    <tr className={p.active ? '' : 'opacity-50'}>
      <td>{p.name}</td>
      <td className="text-muted">{p.category.replace('_', ' ')}</td>
      <td><input aria-label={`Precio ${p.name}`} className="input num w-28 py-1.5" type="number" min={0} step={500} value={price} onChange={(e) => d.set({ price: Number(e.target.value) })} /></td>
      <td className="num text-right">{sold}</td>
      <td><input aria-label={`${p.name} disponible`} type="checkbox" className="accent-violet" checked={p.active} onChange={async (e) => report(await api.updateProduct(p.id, { active: e.target.checked }), e.target.checked ? `${p.name} disponible` : `${p.name} sin stock`)} /></td>
      <td className="text-right whitespace-nowrap">{!d.dirty && sold === 0 && <ConfirmButton label="Borrar" confirm="¿Borrar?" onConfirm={async () => report(await api.deleteProduct(p.id), `${p.name} borrado`)} />}{d.dirty && <Button size="sm" variant="primary" loading={busy} onClick={async () => { setBusy(true); const ok = report(await api.updateProduct(p.id, { price }), 'Precio actualizado'); setBusy(false); if (ok) d.saved(); }}>Guardar</Button>}</td>
    </tr>
  );
}

const CATEGORIES = [
  { value: 'tragos', label: 'Tragos' }, { value: 'cervezas', label: 'Cervezas' }, { value: 'sin_alcohol', label: 'Sin alcohol' },
  { value: 'botellas', label: 'Botellas' }, { value: 'shots', label: 'Shots' },
];

/** Alta rápida de producto: nombre, categoría y precio en una sola fila. */
function NewProduct() {
  const [f, setF] = useState({ name: '', category: 'tragos', price: 0 });
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true);
    const res = await api.createProduct(f);
    setBusy(false);
    if (report(res, `${f.name} agregado a la carta`)) setF({ ...f, name: '', price: 0 });
  }
  return (
    <Card as="section" className="mb-4">
      <CardTitle>Agregar a la carta</CardTitle>
      <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Field label="Producto"><input id="bp-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Fernet con coca" /></Field>
        <Field label="Categoría">
          <select id="bp-cat" className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Precio ($)"><input id="bp-price" className="input num" type="number" inputMode="numeric" min={0} step={500} value={f.price || ''} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
        <Button type="submit" variant="primary" loading={busy} disabled={!f.name.trim()} className="h-12">Agregar</Button>
      </form>
    </Card>
  );
}

