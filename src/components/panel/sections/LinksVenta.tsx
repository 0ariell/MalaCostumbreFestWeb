import { useEffect, useMemo, useState } from 'react';
import { useDB, useSession } from '@/lib/data';
import { activeBatch, available, sellableTypes, unitCredit, unitFee, unitPrice } from '@/lib/domain/batches';
import { buildCheckoutLink, type Cart } from '@/lib/data/cart';
import { money } from '@/lib/domain/money';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardTitle, Field } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { PageHeader } from './shared';

/** Cada link tiene su propia selección; el catálogo y el servidor deciden precios y cupos. */
export default function LinksVenta() {
  const db = useDB();
  const session = useSession();
  const [cart, setCart] = useState<Cart>({});
  const [promoterId, setPromoterId] = useState('');
  const [category, setCategory] = useState<'general' | 'vip'>('general');
  const promoters = db.promoters.filter((p) => p.userId === session.user?.id || session.can('sales.view_all') || session.can('team.manage'));
  const promoter = promoters.find((p) => p.userId === promoterId) ?? promoters.find((p) => p.userId === session.user?.id) ?? promoters[0];
  const types = sellableTypes(db);
  const items = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => {
    const t = types.find((x) => x.id === id);
    const b = t && activeBatch(db, id);
    return t && b ? { t, b, q } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x), [cart, db]);
  const maxFor = (id: string) => { const t = types.find((x) => x.id === id); const b = t && activeBatch(db, id); return t && b ? Math.min(100, t.maxPerOrder, b.free ? b.maxPerDni ?? 1 : 100, available(b)) : 0; };
  const closed = ['pausada', 'finalizado'].includes(db.event.status);
  const stale = items.length !== Object.values(cart).filter((q) => q > 0).length || items.some((i) => i.q > maxFor(i.t.id));
  const url = promoter && items.length && !stale && !closed ? buildCheckoutLink(location.origin, promoter.slug, cart) : '';
  const people = items.reduce((sum, i) => sum + i.q * Math.max(1, i.t.peoplePerUnit), 0);
  const total = items.reduce((sum, i) => sum + i.q * (unitPrice(i.b) + unitFee(i.b)), 0);
  const credit = items.reduce((sum, i) => sum + i.q * unitCredit(i.t, i.b), 0);
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [url]);
  function change(id: string, d: number) { setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(maxFor(id), (c[id] ?? 0) + d)) })); }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); toast('Link de compra copiado'); }
    catch { toast('Seleccioná el link y copialo desde el campo.', 'info'); }
  }
  const message = `Mala Costumbre · ${people} ${people === 1 ? 'persona' : 'personas'}\n${items.map((i) => `${i.q}× ${i.t.name}`).join('\n')}\nTu compra está armada: ${url}`;
  return <>
    <PageHeader title="Links de venta" />
    {!promoter ? <Card><CardTitle>Falta tu código de venta</CardTitle><p className="text-sm text-muted">Pedile a un dueño que active tu acceso como pública para armar links.</p></Card> : <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,1fr)]">
      <Card>
        <CardTitle>Armá la compra</CardTitle>
        {promoters.length > 1 && <Field label="Pública"><select id="link-promoter" className="input" value={promoter.userId} onChange={(e) => setPromoterId(e.target.value)}>{promoters.map((p) => <option key={p.userId} value={p.userId}>{db.profiles.find((x) => x.id === p.userId)?.name ?? p.code}</option>)}</select></Field>}
        <div role="group" aria-label="Tipo de producto" className="my-4 flex gap-2">
          <Button variant={category === 'general' ? 'primary' : 'secondary'} aria-pressed={category === 'general'} onClick={() => setCategory('general')}>General</Button>
          <Button variant={category === 'vip' ? 'primary' : 'secondary'} aria-pressed={category === 'vip'} onClick={() => setCategory('vip')}>Mesas y VIP</Button>
        </div>
        {closed && <p role="status" className="mb-4 text-sm text-muted">La venta está cerrada. Podés revisar los productos; los links se habilitan cuando abra.</p>}
        <ul>
          {types.filter((t) => (t.sector === 'vip') === (category === 'vip')).map((t) => {
            const b = activeBatch(db, t.id); const max = maxFor(t.id); const q = cart[t.id] ?? 0;
            return <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4 last:border-0">
              <div className="min-w-0 flex-1"><h2 className="font-semibold">{t.name}</h2><p className="mt-1 text-sm text-muted">{t.peoplePerUnit} {t.peoplePerUnit === 1 ? 'persona' : 'personas'} por unidad{unitCredit(t, b) > 0 ? ` · ${money(unitCredit(t, b))} de consumo` : ''}</p><p className="num mt-1 text-sm font-medium">{b ? money(unitPrice(b) + unitFee(b)) : 'Agotada'}</p></div>
              <div className="flex items-center gap-2"><Button aria-label={`Quitar ${t.name}`} disabled={!q || closed} onClick={() => change(t.id, -1)}>−</Button><output aria-label={`Cantidad de ${t.name}`} className="num min-w-6 text-center font-bold">{q}</output><Button aria-label={`Agregar ${t.name}`} disabled={!b || q >= max || closed} onClick={() => change(t.id, 1)}>+</Button></div>
            </li>;
          })}
        </ul>
        {!types.some((t) => (t.sector === 'vip') === (category === 'vip')) && <p className="py-4 text-sm text-muted">No hay productos disponibles en esta categoría.</p>}
      </Card>
      <Card className="xl:sticky xl:top-8">
        <CardTitle>El cliente recibe esto</CardTitle>
        <p className="mb-4 text-sm text-muted">Código aplicado: <b className="code text-ink">{promoter.code || promoter.slug}</b></p>
        {stale && <p role="alert" className="mb-4 text-sm text-bad-ink">Cambió la disponibilidad. Volvé a elegir las cantidades o limpiá la selección.</p>}
        {!items.length ? <p className="py-8 text-sm text-muted">Agregá entradas o elegí una mesa para generar el link.</p> : <>
          <ul>{items.map((i) => <li key={i.t.id} className="flex justify-between gap-3 border-b border-line py-3 text-sm"><span>{i.q}× {i.t.name}<span className="mt-1 block text-muted">{i.q * i.t.peoplePerUnit} personas</span></span><span className="num">{money(i.q * (unitPrice(i.b) + unitFee(i.b)))}</span></li>)}</ul>
          <div className="my-4 flex items-end justify-between"><span className="text-sm text-muted">{people} personas{credit > 0 && <span className="block">{money(credit)} de consumo</span>}</span><b className="num text-2xl">{money(total)}</b></div>
          <Field label="Link de compra"><textarea id="prepared-link" readOnly value={url} rows={3} className="input code resize-none text-xs" onFocus={(e) => e.target.select()} placeholder="No disponible mientras la venta esté cerrada." /></Field>
          <div className="mt-4 grid gap-2 sm:grid-cols-2"><Button variant="primary" disabled={!url} onClick={copy}>{copied ? 'Copiado ✓' : 'Copiar link'}</Button>{url ? <LinkButton href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp</LinkButton> : <Button disabled>WhatsApp</Button>}</div>
          {url && <LinkButton href={url} target="_blank" rel="noopener noreferrer" className="mt-2 w-full">Ver compra preparada</LinkButton>}
          <p className="mt-4 text-xs leading-relaxed text-muted">Incluye cargos de servicio. El link no reserva lugares: el precio y el cupo se actualizan al abrir la compra. Cada mesa conserva la cantidad de personas de su producto.</p>
        </>}
        {Object.values(cart).some((q) => q > 0) && <Button className="mt-4 w-full" onClick={() => setCart({})}>Limpiar selección</Button>}
      </Card>
    </div>}
  </>;
}
