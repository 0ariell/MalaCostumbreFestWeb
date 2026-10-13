import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import { money } from '@/lib/domain/money';
import type { BarProduct } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Stat, StatGrid, TableWrap, EmptyState } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';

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
      <StatGrid>
        <Stat label="Crédito vendido con entradas" value={money(sold)} sub={`${db.wallets.length} billeteras`} />
        <Stat label="Crédito consumido" value={money(used)} />
        <Stat label="Crédito sin usar" value={money(sold - used)} sub="Al cerrar la fiesta queda para la producción" />
        <Stat label="Cobrado aparte en barra" value={money(extra)} sub={`${db.barSales.length} ventas`} />
      </StatGrid>
      {db.products.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="Todavía no hay carta">
            Cargá los tragos, cervezas y botellas con su precio. La necesitás si venden entradas con saldo de barra o cobran la barra con el sistema.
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
  const [price, setPrice] = useState(p.price);
  return (
    <tr className={p.active ? '' : 'opacity-50'}>
      <td>{p.name}</td>
      <td className="text-muted">{p.category.replace('_', ' ')}</td>
      <td><input aria-label={`Precio ${p.name}`} className="input num w-28 py-1.5" type="number" min={0} step={500} value={price} onChange={(e) => setPrice(Number(e.target.value))} /></td>
      <td className="num text-right">{sold}</td>
      <td><input aria-label={`${p.name} disponible`} type="checkbox" className="accent-violet" checked={p.active} onChange={async (e) => report(await api.updateProduct(p.id, { active: e.target.checked }), e.target.checked ? `${p.name} disponible` : `${p.name} sin stock`)} /></td>
      <td className="text-right">{price !== p.price && <Button size="sm" variant="primary" onClick={async () => report(await api.updateProduct(p.id, { price }), 'Precio actualizado')}>Guardar</Button>}</td>
    </tr>
  );
}
