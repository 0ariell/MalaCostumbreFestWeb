import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import { money } from '@/lib/domain/money';
import { BAR_CATEGORIES, barCategoryLabel, type BarProduct } from '@/lib/domain/types';
import { BarSummary } from './BarSummary';
import { bar } from '@/lib/door/bar';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field, Stat, StatGrid, TableWrap, EmptyState } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { useDraft } from '../useDraft';
import { ConfirmButton } from '../ConfirmButton';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { BulkBar, runBulk, SelectBox, useSelection } from '../Bulk';

export default function Barra() {
  const db = useDB();
  // Las entradas anuladas o devueltas dejan la billetera en 0 pero con su crédito inicial: no cuentan como vendido ni consumido.
  const dead = new Set(db.tickets.filter((t) => t.status === 'anulada' && t.walletId).map((t) => t.walletId));
  const live = db.wallets.filter((w) => !dead.has(w.id));
  const sold = live.reduce((a, w) => a + w.initial, 0);
  const used = live.reduce((a, w) => a + w.initial - w.balance, 0);
  const units = new Map<string, number>();
  db.barSales.filter((s) => !s.voidedAt).forEach((s) => s.items.forEach((i) => units.set(i.productId, (units.get(i.productId) ?? 0) + i.quantity)));
  const sel = useSelection(db.products.map((p) => p.id));
  const [bulkBusy, setBulkBusy] = useState(false);
  async function bulk(kind: 'disponible' | 'sin_stock' | 'contar' | 'no_contar') {
    setBulkBusy(true);
    const n = sel.count;
    if (kind === 'disponible' || kind === 'sin_stock') {
      if (report(await api.updateProducts(sel.list, { active: kind === 'disponible' }), kind === 'disponible' ? `Listo: ${n} disponibles.` : `Listo: ${n} sin stock.`)) sel.clear();
    } else {
      const items = db.products.filter((p) => sel.has(p.id));
      if (await runBulk(items, (p) => bar.setTracking(p.id, kind === 'contar', p.stockUnits ?? 1), (p) => p.name, kind === 'contar' ? 'Se cuentan en el inventario' : 'Ya no se cuentan')) sel.clear();
    }
    setBulkBusy(false);
  }
  return (
    <>
      <PageHeader title="Barra" />
      <BarSummary />
      <NewProduct />
      <StatGrid>
        <Stat label="Crédito vendido con entradas" value={money(sold)} sub={`${live.length} billeteras`} />
        <Stat label="Crédito consumido" value={money(used)} />
        <Stat label="Crédito sin usar" value={money(sold - used)} sub="Es saldo de la gente: no se devuelve, vale solo durante la fiesta" />
      </StatGrid>
      {db.products.length === 0 ? (
        <div className="mt-4"><EmptyState title="Todavía no hay productos" /></div>
      ) : (
      <Card className="mt-4">
        <CardTitle>Carta</CardTitle>
        <TableWrap>
          <thead><tr>{db.products.length > 1 && <th className="w-12"><SelectBox checked={sel.all} indeterminate={sel.some} onChange={() => sel.setAll(!sel.all)} label={sel.all ? 'Quitar la selección de productos' : 'Seleccionar todos los productos'} /></th>}<th>Producto</th><th>Categoría</th><th>Precio</th><th className="text-right">Vendidos</th><th>Disponible</th><th>Se cuenta</th><th /></tr></thead>
          <tbody>{db.products.map((p) => <ProductRow key={p.id} p={p} sold={units.get(p.id) ?? 0} pick={db.products.length > 1 ? { on: sel.has(p.id), toggle: () => sel.toggle(p.id) } : undefined} />)}</tbody>
        </TableWrap>
      </Card>
      )}
      <BulkBar sel={sel} noun="productos">
        <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => bulk('disponible')}>Disponibles</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('sin_stock')}>Sin stock</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('contar')}>Contar</Button>
        <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => bulk('no_contar')}>No contar</Button>
      </BulkBar>
    </>
  );
}

function ProductRow({ p, sold, pick }: { p: BarProduct; sold: number; pick?: { on: boolean; toggle: () => void } }) {
  const d = useDraft({ price: p.price });
  const price = d.draft.price;
  const [busy, setBusy] = useState(false);
  const [units, setUnits] = useState(p.stockUnits ?? 1);
  return (
    <tr className={`${p.active ? '' : 'opacity-50'} ${pick?.on ? 'bg-chrome/5' : ''}`}>
      {pick && <td><SelectBox checked={pick.on} onChange={pick.toggle} label={`Seleccionar ${p.name}`} /></td>}
      <td>{p.name}</td>
      <td className="text-muted">{barCategoryLabel(p.category)}</td>
      <td><MoneyInput aria-label={`Precio ${p.name}`} className="input num w-28 py-1.5" value={price} onChange={(e) => d.set({ price: Number(e.target.value) })} /></td>
      <td className="num text-right">{sold}</td>
      <td><input aria-label={`${p.name} disponible`} type="checkbox" className="accent-violet" checked={p.active} onChange={async (e) => report(await api.updateProduct(p.id, { active: e.target.checked }), e.target.checked ? `${p.name} disponible` : `${p.name} sin stock`)} /></td>
      <td className="whitespace-nowrap">
        <input aria-label={`${p.name} se cuenta`} type="checkbox" className="accent-violet" checked={!!p.trackStock} onChange={async (e) => report(await bar.setTracking(p.id, e.target.checked, units), e.target.checked ? `${p.name} se cuenta en el inventario` : `${p.name} ya no se cuenta`)} />
        {p.trackStock && (
          <label className="ml-2 inline-flex items-center gap-1 text-[13px] text-muted">gasta
            <input aria-label={`Unidades por venta de ${p.name}`} type="number" min={1} max={24} className="input num w-16 py-1" value={units}
              onChange={(e) => setUnits(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
              onBlur={async () => { if (units !== (p.stockUnits ?? 1)) report(await bar.setTracking(p.id, true, units), `${p.name}: cada venta gasta ${units}`); }} />
          </label>
        )}
      </td>
      <td className="text-right whitespace-nowrap">{!d.dirty && sold === 0 && <ConfirmButton label="Borrar" confirm="¿Borrar? Si una barra tiene una venta sin señal con este producto, no se va a poder cargar." onConfirm={async () => report(await api.deleteProduct(p.id), `${p.name} borrado`)} />}{d.dirty && <Button size="sm" variant="primary" loading={busy} onClick={async () => { setBusy(true); const ok = report(await api.updateProduct(p.id, { price }), 'Precio actualizado'); setBusy(false); if (ok) d.saved(); }}>Guardar</Button>}</td>
    </tr>
  );
}

const CATEGORIES = BAR_CATEGORIES.map((c) => ({ value: c.id, label: c.label }));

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
        <Field label="Precio ($)"><MoneyInput id="bp-price" className="input num" value={f.price || ''} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
        <Button type="submit" variant="primary" loading={busy} disabled={!f.name.trim()} className="h-12">Agregar</Button>
      </form>
    </Card>
  );
}

