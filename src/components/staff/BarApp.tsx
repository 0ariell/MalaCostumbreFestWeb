import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import { parseToken, verifyToken, dynamicToken } from '@/lib/domain/qr';
import { splitCharge } from '@/lib/domain/wallet';
import { money, time } from '@/lib/domain/money';
import type { BarProduct, Ticket } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, ListRow, Progress, Segmented } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { DEMO_USERS } from '@/lib/data/mock/seed';
import { Scanner } from './Scanner';
import { StaffShell } from './StaffShell';

const STATIONS = ['Barra principal', 'Barra VIP'];
const CATEGORIES: { id: BarProduct['category']; label: string }[] = [
  { id: 'tragos', label: 'Tragos' }, { id: 'cervezas', label: 'Cervezas' }, { id: 'shots', label: 'Shots' },
  { id: 'sin_alcohol', label: 'Sin alcohol' }, { id: 'botellas', label: 'Botellas' },
];

export default function BarApp() {
  const db = useDB();
  const [station, setStation] = useState(STATIONS[0]!);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<'efectivo' | 'qr_mp'>('efectivo');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState('');

  const ticket = ticketId ? db.tickets.find((t) => t.id === ticketId) : undefined;
  const wallet = ticket?.walletId ? db.wallets.find((w) => w.id === ticket.walletId) : undefined;
  const items = Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => ({ p: db.products.find((x) => x.id === id)!, q }));
  const total = items.reduce((a, i) => a + i.p.price * i.q, 0);
  const split = splitCharge(total, wallet ? wallet.balance : null);
  const sales = db.barSales.filter((s) => s.station === station);

  async function identify(raw: string) {
    const p = parseToken(raw);
    const t = p && db.tickets.find((x) => x.id === p.ticketId);
    if (!p || !t) return toast('Ese QR no es una entrada de Mala Costumbre.', 'bad');
    const check = await verifyToken(p, t.qrSecret);
    if (check === 'firma_invalida') return toast('QR inválido.', 'bad');
    if (check === 'vencido') return toast('QR vencido: pedile que abra la entrada en la web.', 'bad');
    if (t.status === 'anulada') return toast('Entrada anulada.', 'bad');
    pickTicket(t);
  }

  function pickTicket(t: Ticket) {
    setTicketId(t.id);
    setLast('');
    if (!t.walletId) toast(`${t.holderName} no tiene saldo de barra: se cobra todo aparte.`);
  }

  async function simulate(kind: 'random' | 'martina') {
    const t = kind === 'martina'
      ? db.tickets.find((x) => x.ownerId === DEMO_USERS.martina && x.walletId)
      : (() => { const pool = db.tickets.filter((x) => x.walletId && (db.wallets.find((w) => w.id === x.walletId)?.balance ?? 0) > 0); return pool[Math.floor(Math.random() * pool.length)]; })();
    if (!t) return toast('No hay entradas con saldo.', 'bad');
    await identify(await dynamicToken(t.id, t.qrSecret));
  }

  async function charge() {
    setBusy(true);
    const res = await api.barCharge({ walletId: wallet?.id, items: items.map((i) => ({ productId: i.p.id, quantity: i.q })), extraMethod: method, station });
    setBusy(false);
    if (!res.ok) return toast(res.error, 'bad');
    const s = res.value;
    setLast(`Cobrado ${money(s.total)}${s.fromWallet ? ` · ${money(s.fromWallet)} del saldo` : ''}${s.paidExtra ? ` · ${money(s.paidExtra)} en ${s.extraMethod === 'efectivo' ? 'efectivo' : 'QR'}` : ''}`);
    setCart({});
  }

  return (
    <StaffShell
      title={station}
      perm="bar.charge"
      right={<select aria-label="Barra" className="input w-auto py-1.5" value={station} onChange={(e) => setStation(e.target.value)}>{STATIONS.map((s) => <option key={s}>{s}</option>)}</select>}
    >
      <div className="grid items-start gap-4 pb-20 lg:grid-cols-[1.4fr_1fr] lg:pb-0">
          <Card className="lg:col-start-2 lg:row-start-1">
            <CardTitle right={ticket && <Button size="sm" variant="ghost" onClick={() => setTicketId(null)}>Quitar</Button>}>Cliente</CardTitle>
            {ticket ? (
              <>
                <b className="text-lg">{ticket.holderName}</b>
                <div className="text-xs text-faint">{db.ticketTypes.find((t) => t.id === ticket.ticketTypeId)?.name}{ticket.seatRole && ` · ${ticket.seatRole === 'titular' ? 'titular de mesa' : 'invitado de mesa'}`}</div>
                {wallet ? (
                  <div className="mt-3">
                    <div className="text-xs text-muted">{ticket.seatRole ? 'Saldo compartido de la mesa' : 'Saldo disponible'}</div>
                    <div className="num text-3xl font-semibold">{money(wallet.balance)}</div>
                    <div className="mt-1.5"><Progress value={wallet.balance} max={wallet.initial} /></div>
                  </div>
                ) : <div className="mt-2"><Badge>Sin saldo de barra</Badge></div>}
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted">Escaneá el QR de la entrada para cobrar con su saldo. Sin QR, se cobra todo aparte.</p>
                <Scanner onScan={identify} label="Escanear QR del cliente" />
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" onClick={() => simulate('martina')}>Simular: Martina</Button>
                  <Button size="sm" onClick={() => simulate('random')}>Simular: otro cliente</Button>
                </div>
              </div>
            )}
          </Card>
        <Card className="lg:col-start-1 lg:row-span-3 lg:row-start-1">
          {CATEGORIES.map((c) => {
            const ps = db.products.filter((p) => p.category === c.id && p.active);
            if (!ps.length) return null;
            return (
              <div key={c.id} className="mb-4 last:mb-0">
                <h2 className="mb-2 text-sm font-semibold text-muted">{c.label}</h2>
                <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,140px),1fr))]">
                  {ps.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => { setCart({ ...cart, [p.id]: (cart[p.id] ?? 0) + 1 }); setLast(''); }}
                      className="flex min-h-[84px] cursor-pointer flex-col gap-1 rounded-[var(--radius-box)] border border-line-strong bg-surface-2 p-3 text-left hover:border-chrome/60 active:scale-[.98]"
                    >
                      <b className="font-semibold">{p.name}</b>
                      <span className="num text-muted">{money(p.price)}</span>
                      {cart[p.id] ? <span className="self-start"><Badge tone="vio">× {cart[p.id]}</Badge></span> : null}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </Card>
          <div id="pedido" className="scroll-mt-20 lg:col-start-2"><Card>
            <CardTitle>Pedido</CardTitle>
            {items.length ? (
              <>
                {items.map((i) => (
                  <ListRow key={i.p.id}>
                    <span className="min-w-0 truncate">{i.q} × {i.p.name}</span>
                    <span className="flex items-center gap-2"><span className="num">{money(i.p.price * i.q)}</span><Button size="sm" variant="ghost" aria-label={`Quitar un ${i.p.name}`} onClick={() => setCart({ ...cart, [i.p.id]: i.q - 1 })}>−</Button></span>
                  </ListRow>
                ))}
                <ListRow><span>Total</span><b className="num">{money(total)}</b></ListRow>
                {wallet && <ListRow><span className="text-muted">Del saldo</span><span className="num">−{money(split.fromWallet)}</span></ListRow>}
                <ListRow><b>{split.extra ? 'A cobrar aparte' : 'Nada más para cobrar'}</b><b className="num text-lg">{money(split.extra)}</b></ListRow>
                {split.extra > 0 && <div className="mt-3"><Segmented label="Medio de pago" value={method} onChange={setMethod} options={[{ value: 'efectivo', label: 'Efectivo' }, { value: 'qr_mp', label: 'QR Mercado Pago' }]} /></div>}
                <Button className="mt-3 w-full" size="lg" variant="primary" loading={busy} onClick={charge}>Confirmar {money(total)}</Button>
              </>
            ) : <Empty>Tocá productos de la carta.</Empty>}
            {last && <p className="mt-3 rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-sm text-[#86efac]">{last}</p>}
          </Card></div>
          <Card className="lg:col-start-2">
            <CardTitle right={<span className="num text-sm">{sales.length} ventas</span>}>Caja de {station.toLowerCase()}</CardTitle>
            <ListRow><span className="text-muted">Descontado de saldos</span><span className="num">{money(sales.reduce((a, s) => a + s.fromWallet, 0))}</span></ListRow>
            <ListRow><span className="text-muted">Efectivo</span><span className="num">{money(sales.filter((s) => s.extraMethod === 'efectivo').reduce((a, s) => a + s.paidExtra, 0))}</span></ListRow>
            <ListRow><span className="text-muted">QR Mercado Pago</span><span className="num">{money(sales.filter((s) => s.extraMethod === 'qr_mp').reduce((a, s) => a + s.paidExtra, 0))}</span></ListRow>
            {sales.slice(-3).reverse().map((s) => <ListRow key={s.id}><span className="text-xs text-faint">{time(s.at)} · {s.items.reduce((a, i) => a + i.quantity, 0)} ítems</span><span className="num text-xs">{money(s.total)}</span></ListRow>)}
          </Card>
      </div>
      {items.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface-2/95 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] backdrop-blur-sm lg:hidden">
          <a href="#pedido" className="flex h-12 items-center justify-between rounded-[var(--radius-ctl)] bg-chrome px-4 font-semibold text-[#120a1f]">
            <span className="text-sm">{(() => { const n = items.reduce((a, i) => a + i.q, 0); return `${n} ${n === 1 ? 'ítem' : 'ítems'}`; })()}{split.extra > 0 ? ` · ${money(split.extra)} aparte` : wallet ? ' · todo con saldo' : ''}</span>
            <span className="num">Ver pedido · {money(total)}</span>
          </a>
        </div>
      )}
    </StaffShell>
  );
}
