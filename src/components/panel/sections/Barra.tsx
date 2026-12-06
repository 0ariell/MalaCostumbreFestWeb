import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/data';
import { useRefs, type Refs } from '@/lib/data/refs';
import { useQuery } from '@/lib/data/query';
import { barStats } from '@/lib/data/supabase/barStats';
import { money } from '@/lib/domain/money';
import { BAR_CATEGORIES, barCategoryLabel, type BarProduct } from '@/lib/domain/types';
import { BarSummary } from './BarSummary';
import { bar } from '@/lib/door/bar';
import { barMargin } from '@/lib/data/supabase/barMargin';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field, Stat, StatGrid, Switch, TableWrap, EmptyState } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { ErrorState } from '@/components/ui/DataState';
import { LoadError, PageHeader, SectionSkeleton } from './shared';
import { useDraft } from '../useDraft';
import { useConfirmDelete } from '@/components/ui/useConfirm';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { BulkBar, runBulk, SelectBox, useSelection } from '../Bulk';

export default function Barra() {
  const refs = useRefs();
  if (!refs.data) return refs.error ? <LoadError message={refs.error} retry={() => void refs.refetch()} /> : <SectionSkeleton />;
  return <BarMenu db={refs.data} />;
}

function BarMenu({ db }: { db: Refs }) {
  // Crédito vendido y consumido y unidades por producto: los suma la base (F5.4). Las billeteras de entradas anuladas
  // (quedan en 0 con su crédito inicial) no cuentan.
  const stats = useQuery('barra-numeros', (signal) => barStats(signal), { tables: ['wallets', 'tickets', 'bar_sales'], fallbackMs: 60_000, staleMs: 30_000 });
  const st = stats.data;
  const sold = st?.sold ?? 0;
  const used = st?.used ?? 0;
  const units = new Map(Object.entries(st?.units ?? {}));
  const sel = useSelection(db.products.map((p) => p.id));
  const { confirmDelete, dialog } = useConfirmDelete();
  /** Borrar un producto que nunca se vendió (el servidor lo vuelve a chequear en las ventas). Si no se puede, sugiere apagarlo. */
  async function remove(p: BarProduct) {
    if (!await confirmDelete({ what: 'el producto', detail: <><b className="text-ink">{p.name}</b> sale de la carta para siempre. Si una barra tiene una venta sin señal con este producto, no se va a poder cargar: si dudás, apagá “Disponible”.</> })) return;
    report(await api.deleteProduct(p.id), `${p.name} borrado`);
  }
  // La carta, por sección (Tragos, Promos, Combos, Botellas…) y por nombre: igual que en la barra.
  const order = BAR_CATEGORIES.map((c) => c.id);
  const rank = (c: string) => (order.indexOf(c) === -1 ? 99 : order.indexOf(c));
  const sortedProducts = [...db.products].sort((a, b) => rank(a.category) - rank(b.category) || a.name.localeCompare(b.name));
  const [bulkBusy, setBulkBusy] = useState(false);
  // Lo que nos sale cada bebida cerrada (solo lo ven los dueños). Sin costo = trago o algo que no se mide.
  const [costs, setCosts] = useState<Record<string, number> | null>(null);
  const loadCosts = useCallback(async () => { const r = await barMargin.costs(); if (r.ok) setCosts(r.value); }, []);
  useEffect(() => { void loadCosts(); }, [loadCosts]);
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
      <PageHeader title="Carta de la barra" />
      <BarSummary />
      <NewProduct />
      {!st && stats.error ? <ErrorState title="No pudimos traer el crédito de barra." message={stats.error} retry={() => void stats.refetch()} />
      : <StatGrid>
        <Stat label="Crédito vendido con entradas" value={st ? money(sold) : '…'} sub={st ? `${st.wallets} billeteras` : 'Cargando…'} />
        <Stat label="Crédito consumido" value={st ? money(used) : '…'} />
        <Stat label="Crédito sin usar" value={st ? money(sold - used) : '…'} sub="Es saldo de la gente: no se devuelve, vale solo durante la fiesta" />
      </StatGrid>}
      {db.products.length === 0 ? (
        <div className="mt-4"><EmptyState title="Todavía no hay productos" /></div>
      ) : (
      <Card className="mt-4">
        <CardTitle>Carta</CardTitle>
        <TableWrap>
          <thead><tr>{db.products.length > 1 && <th className="w-12"><SelectBox checked={sel.all} indeterminate={sel.some} onChange={() => sel.setAll(!sel.all)} label={sel.all ? 'Quitar la selección de productos' : 'Seleccionar todos los productos'} /></th>}<th>Producto</th><th>Categoría</th><th>Precio</th><th><span className="block">Nos sale</span><span className="block text-[12px] font-normal text-faint">solo bebidas cerradas</span></th><th className="text-right">Vendidos</th><th>Disponible</th><th>Se cuenta</th><th /></tr></thead>
          <tbody>{sortedProducts.map((p) => <ProductRow key={p.id} p={p} sold={st ? units.get(p.id) ?? 0 : undefined} failed={!st && !!stats.error} cost={costs ? costs[p.id] ?? null : undefined} onCost={loadCosts} onDelete={() => void remove(p)} pick={db.products.length > 1 ? { on: sel.has(p.id), toggle: () => sel.toggle(p.id) } : undefined} />)}</tbody>
        </TableWrap>
      </Card>
      )}
      <BulkBar sel={sel} noun="productos">
        <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => bulk('disponible')}>Disponibles</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('sin_stock')}>Sin stock</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('contar')}>Contar</Button>
        <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => bulk('no_contar')}>No contar</Button>
      </BulkBar>
      {dialog}
    </>
  );
}

function ProductRow({ p, sold, failed, cost, onCost, onDelete, pick }: { p: BarProduct; sold?: number; failed?: boolean; cost?: number | null; onCost: () => Promise<void>; onDelete: () => void; pick?: { on: boolean; toggle: () => void } }) {
  const d = useDraft({ price: p.price });
  const price = d.draft.price;
  const [busy, setBusy] = useState(false);
  const [units, setUnits] = useState(p.stockUnits ?? 1);
  const [saving, setSaving] = useState<'active' | 'track' | null>(null);
  async function setActive(v: boolean) {
    setSaving('active');
    report(await api.updateProduct(p.id, { active: v }), v ? `${p.name} disponible` : `${p.name} sin stock`);
    setSaving(null);
  }
  async function setTrack(v: boolean) {
    setSaving('track');
    report(await bar.setTracking(p.id, v, units), v ? `${p.name} se cuenta en el inventario` : `${p.name} ya no se cuenta`);
    setSaving(null);
  }
  return (
    <tr className={`${p.active ? '' : 'opacity-50'} ${pick?.on ? 'bg-chrome/5' : ''}`}>
      {pick && <td><SelectBox checked={pick.on} onChange={pick.toggle} label={`Seleccionar ${p.name}`} /></td>}
      <td>{p.name}</td>
      <td className="text-muted">{barCategoryLabel(p.category)}</td>
      <td><MoneyInput aria-label={`Precio ${p.name}`} className="input num w-28 py-1.5" value={price} onChange={(e) => d.set({ price: Number(e.target.value) })} /></td>
      <td><CostCell p={p} cost={cost} onSaved={onCost} /></td>
      <td className="num text-right">{sold ?? (failed ? '—' : '…')}</td>
      <td><Switch checked={p.active} busy={saving === 'active'} onChange={(v) => void setActive(v)} label={`${p.name} disponible`} on="Sí" off="No" /></td>
      <td className="whitespace-nowrap"><span className="inline-flex items-center gap-2">
        <Switch checked={!!p.trackStock} busy={saving === 'track'} onChange={(v) => void setTrack(v)} label={`${p.name} se cuenta`} on="Sí" off="No" />
        {p.trackStock && (
          <label className="inline-flex items-center gap-1 text-[13px] text-muted">gasta
            <input aria-label={`Unidades por venta de ${p.name}`} type="number" min={1} max={24} className="input num w-16 py-1" value={units}
              onChange={(e) => setUnits(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
              onBlur={async () => { if (units !== (p.stockUnits ?? 1)) report(await bar.setTracking(p.id, true, units), `${p.name}: cada venta gasta ${units}`); }} />
          </label>
        )}
      </span></td>
      <td className="text-right whitespace-nowrap">{!d.dirty && sold === 0 && <Button size="sm" variant="ghost" className="text-bad-ink" aria-label={`Borrar ${p.name}`} onClick={onDelete}>Borrar</Button>}{d.dirty && <Button size="sm" variant="primary" loading={busy} onClick={async () => { setBusy(true); const ok = report(await api.updateProduct(p.id, { price }), 'Precio actualizado'); setBusy(false); if (ok) d.saved(); }}>Guardar</Button>}</td>
    </tr>
  );
}

/** "Nos sale": se guarda al salir del campo. Vacío = sin costo (no entra en la ganancia de lo cerrado). */
function CostCell({ p, cost, onSaved }: { p: BarProduct; cost?: number | null; onSaved: () => Promise<void> }) {
  const [value, setValue] = useState<string>(cost == null ? '' : String(cost));
  useEffect(() => { setValue(cost == null ? '' : String(cost)); }, [cost]);
  if (cost === undefined) return <span className="text-faint">…</span>;
  async function save() {
    const next = value === '' ? null : Number(value);
    if (next === cost) return;
    if (report(await barMargin.setCost(p.id, next), next == null ? `${p.name}: sin costo` : `${p.name}: nos sale ${money(next)}`)) await onSaved();
  }
  const over = cost != null && cost >= p.price;
  return (
    <span className="block">
      <MoneyInput aria-label={`Cuánto nos sale ${p.name}`} placeholder="—" className="input num w-28 py-1.5" value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => void save()}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      {over && <span className="mt-1 block text-[12px] font-semibold text-warn-ink">Sale más de lo que cobramos</span>}
    </span>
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

