import { choiceCost, choiceLimit, isExtra, rulesOf } from '@/lib/domain/extras';
import { extraText } from '@/lib/domain/extraText';
import { useEffect, useMemo, useState } from 'react';
import { useSession } from '@/lib/data';
import { activeBatch, available, typesSorted, unitCredit, unitFee, unitPrice } from '@/lib/domain/batches';
import { buildCheckoutLink, type Cart } from '@/lib/data/cart';
import { money } from '@/lib/domain/money';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardTitle, Field, ToggleRow } from '@/components/ui/primitives';
import { report, toast } from '@/components/ui/toast';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { salesLinks } from '@/lib/data/supabase/salesLinks';
import { PageHeader, RefsGate, useBaseDB } from './shared';

/** Cada link tiene su propia selección; el catálogo y el servidor deciden precios y cupos. */
function LinksVentaBody() {
  const db = useBaseDB();
  const session = useSession();
  const [cart, setCart] = useState<Cart>({});
  const [promoterId, setPromoterId] = useState('');
  const [category, setCategory] = useState<'general' | 'vip'>('general');
  const [deposits, setDeposits] = useState<Record<string, number>>({});
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState({ fingerprint: '', url: '' });
  const promoters = db.promoters.filter((p) => p.userId === session.user?.id || session.can('sales.view_all') || session.can('team.manage'));
  const isPromoter = promoters.some((p) => p.userId === session.user?.id);
  const showSelector = !isPromoter || promoters.length > 1;
  const promoter = promoters.find((p) => p.userId === promoterId) ?? promoters.find((p) => p.userId === session.user?.id) ?? promoters[0];
  const selector = <Field label="Pública"><select id="link-promoter" className="input" value={promoter?.userId || ''} disabled={!promoters.length} onChange={(e) => setPromoterId(e.target.value)}>{!promoters.length && <option value="">No hay públicas disponibles</option>}{promoters.map((p) => <option key={p.userId} value={p.userId}>{db.profiles.find((x) => x.id === p.userId)?.name ?? p.code}</option>)}</select></Field>;

  const types = typesSorted(db).filter((t) => !t.archivedAt && t.sellable !== false);
  const items = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => {
    const t = types.find((x) => x.id === id);
    const b = t && activeBatch(db, id);
    return t && b ? { t, b, q } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x), [cart, db]);
  const maxFor = (id: string) => { const t = types.find((x) => x.id === id); const b = t && activeBatch(db, id); return t && b ? Math.min(100, t.maxPerOrder, b.free && b.maxPerDni ? b.maxPerDni : 100, available(b), choiceLimit(db, t, items.filter((i) => i.t.id !== id))) : 0; };
  const closed = ['pausada', 'finalizado'].includes(db.event.status);
  const stale = items.length !== Object.values(cart).filter((q) => q > 0).length || items.some((i) => i.q > maxFor(i.t.id));
  const needsQuote = items.some((i) => deposits[i.t.id] !== undefined || i.t.active === false);
  const fingerprint = JSON.stringify([cart, deposits, promoter?.userId, items.map((i) => [i.b.id,i.b.price,i.b.serviceFee])]);
  const invalidDeposit = items.some((i) => deposits[i.t.id] !== undefined && (!Number.isInteger(deposits[i.t.id]) || deposits[i.t.id] <= unitFee(i.b) || deposits[i.t.id] > unitPrice(i.b)+unitFee(i.b)));
  const url = promoter && items.length && !stale && !closed && !invalidDeposit
    ? needsQuote ? generated.fingerprint === fingerprint ? generated.url : '' : buildCheckoutLink(location.origin, promoter.slug, cart) : '';
  const people = items.reduce((sum, i) => sum + (isExtra(i.t) ? 0 : i.q * Math.max(1, i.t.peoplePerUnit)), 0);
  const extras = items.reduce((sum, i) => sum + (isExtra(i.t) ? i.q : 0), 0);
  // Los adicionales obligatorios que se pagan aparte los elige el comprador: el link directo va, la reserva con precio fijo no.
  const charged = items.find((i) => rulesOf(i.t).some((r) => !r.included));
  const who = [people > 0 && `${people} ${people === 1 ? 'persona' : 'personas'}`, extras > 0 && `${extras} ${extras === 1 ? 'adicional' : 'adicionales'}`].filter(Boolean).join(' y ');
  const total = items.reduce((sum, i) => sum + i.q * (unitPrice(i.b) + unitFee(i.b) + choiceCost(db, i.t).min), 0);
  const from = items.some((i) => choiceCost(db, i.t).varies);
  const credit = items.reduce((sum, i) => sum + i.q * unitCredit(i.t, i.b), 0);
  const payNow = items.reduce((sum, i) => sum + i.q * (deposits[i.t.id] ?? unitPrice(i.b)+unitFee(i.b)+choiceCost(db, i.t).min), 0);
  async function generate() {
    if (!promoter) return;
    setGenerating(true);
    const r = await salesLinks.create(promoter.userId, items.map((i) => ({ ticketTypeId: i.t.id, quantity: i.q, deposit: deposits[i.t.id] })));
    setGenerating(false);
    if (r.ok) setGenerated({ fingerprint, url: `${location.origin}/checkout?reserva=${r.value}` });
    else report(r, '');
  }
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [url]);
  function change(id: string, d: number) { setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(maxFor(id), (c[id] ?? 0) + d)) })); }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); toast('Link de compra copiado'); }
    catch { toast('Seleccioná el link y copialo desde el campo.', 'info'); }
  }
  const message = `Mala Costumbre · ${who}\n${items.map((i) => `${i.q}× ${i.t.name}`).join('\n')}\nTu compra está armada: ${url}`;

  if (promoter && !promoter.canSell) {
    return (
      <>
        <PageHeader title="Links de venta" />
        {showSelector && selector}
        <Card>
          <CardTitle>Tus ventas están deshabilitadas</CardTitle>
          <p className="text-sm text-muted">Por ahora no tenés permiso para generar links de compra, reserva o seña. Cuando los dueños habiliten tus ventas, vas a poder volver a utilizarlos. Tu historial y estadísticas se conservan.</p>
        </Card>
      </>
    );
  }

  if (!promoter) return (
    <Card>{showSelector && selector}<CardTitle>Falta tu código de venta</CardTitle><p className="text-sm text-muted">Pedile a un dueño que active tu acceso como pública para armar links.</p></Card>
  );
  return <>
    <PageHeader title="Links de venta" />
    {!promoter ? <Card>{showSelector && selector}<CardTitle>Falta tu código de venta</CardTitle><p className="text-sm text-muted">Pedile a un dueño que active tu acceso como pública para armar links.</p></Card> : <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,1fr)]">
      <Card>
        <CardTitle>Armá la compra</CardTitle>
        {showSelector && selector}
        <div role="group" aria-label="Tipo de producto" className="my-4 flex gap-2">
          <Button variant={category === 'general' ? 'primary' : 'secondary'} aria-pressed={category === 'general'} onClick={() => setCategory('general')}>General</Button>
          <Button variant={category === 'vip' ? 'primary' : 'secondary'} aria-pressed={category === 'vip'} onClick={() => setCategory('vip')}>Mesas y VIP</Button>
        </div>
        {closed && <p role="status" className="mb-4 text-sm text-muted">La venta está cerrada. Podés revisar los productos; los links se habilitan cuando abra.</p>}
        <ul>
          {types.filter((t) => (t.sector === 'vip') === (category === 'vip')).map((t) => {
            const b = activeBatch(db, t.id); const max = maxFor(t.id); const q = cart[t.id] ?? 0;
            return <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4 last:border-0">
              <div className="min-w-0 flex-1"><h2 className="font-semibold">{t.name}{t.active === false && <span className="ml-2 text-xs text-muted">Oculta en la web</span>}</h2><p className="mt-1 text-sm text-muted">{isExtra(t) ? `${extraText(t).label}: no es entrada` : `${t.peoplePerUnit} ${t.peoplePerUnit === 1 ? 'persona' : 'personas'} por unidad`}{unitCredit(t, b) > 0 ? ` · ${money(unitCredit(t, b))} de consumo` : ''}</p><p className="num mt-1 text-sm font-medium">{b ? money(unitPrice(b) + unitFee(b)) : 'Agotada'}</p></div>
              <div className="flex items-center gap-2"><Button aria-label={`Quitar ${t.name}`} disabled={!q || closed} onClick={() => change(t.id, -1)}>−</Button><output aria-label={`Cantidad de ${t.name}`} className="num min-w-6 text-center font-bold">{q}</output><Button aria-label={`Agregar ${t.name}`} disabled={!b || q >= max || closed} onClick={() => change(t.id, 1)}>+</Button></div>
              {q>0 && b && !b.free && (t.kind==='mesa' || t.kind==='vip') && !t.allowDeposit && <p className="content-appear w-full text-[13px] text-muted">Se paga completo: no admite seña.</p>}
              {q>0 && b && !b.free && (t.kind==='mesa' || t.kind==='vip') && t.allowDeposit && <div className="content-appear flex w-full flex-col gap-3">
                <ToggleRow label="Cobrar una seña" detail="Paga una parte ahora y el resto queda como saldo pendiente." checked={deposits[t.id]!==undefined} onChange={(on) => setDeposits((d) => { const next={...d}; if(on) next[t.id]=Math.max(unitFee(b)+1,Math.round((unitPrice(b)+unitFee(b))*0.4)); else delete next[t.id]; return next; })} />
                {deposits[t.id]!==undefined && <Field label={`A cobrar ahora por unidad · ${t.name}`} hint="Incluye el cargo de servicio. El resto queda como saldo pendiente."><MoneyInput className="input num" value={deposits[t.id]} onChange={(e) => setDeposits({...deposits,[t.id]:Number(e.target.value)})} /></Field>}
              </div>}
            </li>;
          })}
        </ul>
        {!types.some((t) => (t.sector === 'vip') === (category === 'vip')) && <p className="py-4 text-sm text-muted">No hay productos disponibles en esta categoría.</p>}
        {stale && <p role="alert" className="mt-3 text-sm text-bad-ink">Cambió la disponibilidad. Volvé a elegir las cantidades o limpiá la selección.</p>}
        {Object.values(cart).some((q) => q > 0) && <Button className="mt-4 w-full" onClick={() => setCart({})}>Limpiar selección</Button>}
      </Card>
      {items.length>0 && <Card className="content-appear xl:sticky xl:top-8">
        <CardTitle>El cliente recibe esto</CardTitle>
        <p className="mb-4 text-sm text-muted">Código aplicado: <b className="code text-ink">{promoter.code || promoter.slug}</b></p>
        <>
          <ul>{items.map((i) => <li key={i.t.id} className="flex justify-between gap-3 border-b border-line py-3 text-[16px]"><span>{i.q}× {i.t.name}<span className="mt-1 block text-muted">{isExtra(i.t) ? `${extraText(i.t).label}: no es entrada` : `${i.q * i.t.peoplePerUnit} personas`}</span></span><span className="num">{money(i.q * (unitPrice(i.b) + unitFee(i.b)))}</span></li>)}</ul>
          <div className="my-4 flex items-end justify-between"><span className="text-sm text-muted">{who}{credit > 0 && <span className="block">{money(credit)} de consumo</span>}</span><b className="num text-2xl">{from && <span className="text-sm font-normal text-muted">Desde </span>}{money(total)}</b></div>
          {payNow<total && <div className="mb-4 rounded-[var(--radius-ctl)] bg-surface-2 p-3 text-sm"><p>Seña a cobrar: <b className="num">{money(payNow)}</b></p><p>Saldo pendiente: <b className="num">{money(total-payNow)}</b></p><p className="mt-2 text-muted">El QR se habilita al confirmar la seña. El consumo se habilita al completar el saldo.</p></div>}
          {invalidDeposit && <p role="alert" className="mb-3 text-sm text-bad-ink">La seña debe superar el cargo de servicio y no exceder el precio completo.</p>}
          {items.some((i) => rulesOf(i.t).length > 0) && <p className="mb-3 text-sm text-muted">Al abrir el link, el cliente elige los adicionales que lleva su entrada.</p>}
          {needsQuote && charged && <p role="alert" className="mb-3 text-sm text-bad-ink">{charged.t.name} lleva un adicional que se paga aparte: por ahora no se puede reservar ni señar por link.</p>}
          {needsQuote && !url && <Button className="mb-3 w-full" variant="primary" loading={generating} disabled={stale || closed || invalidDeposit || !!charged} onClick={generate}>Generar link de reserva</Button>}
          <Field label="Link de compra"><textarea id="prepared-link" readOnly value={url} rows={3} className="input code resize-none text-xs" onFocus={(e) => e.target.select()} placeholder="No disponible mientras la venta esté cerrada." /></Field>
          <div className="mt-4 grid gap-2 sm:grid-cols-2"><Button variant="primary" disabled={!url} onClick={copy}>{copied ? 'Copiado' : 'Copiar link'}</Button>{url ? <LinkButton href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp</LinkButton> : <Button disabled>WhatsApp</Button>}</div>
          {url && <LinkButton href={url} target="_blank" rel="noopener noreferrer" className="mt-2 w-full">Ver compra preparada</LinkButton>}
          <p className="mt-4 text-xs leading-relaxed text-muted">Incluye cargos de servicio. El link no reserva lugares: el precio y el cupo se actualizan al abrir la compra. Cada mesa conserva la cantidad de personas de su producto.</p>
        </>
      </Card>}
    </div>}
  </>;
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function LinksVenta() {
  return <RefsGate><LinksVentaBody /></RefsGate>;
}
