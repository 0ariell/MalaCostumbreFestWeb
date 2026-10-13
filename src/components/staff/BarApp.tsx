import { useMemo, useState } from 'react';
import { useDB } from '@/lib/data';
import { bar, type BarClient } from '@/lib/door/bar';
import { splitCharge } from '@/lib/domain/wallet';
import { money } from '@/lib/domain/money';
import type { BarProduct } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, ListRow, Progress } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { Scanner } from './Scanner';
import { StaffShell } from './StaffShell';

const CATEGORIES: { id: BarProduct['category']; label: string }[] = [
  { id: 'tragos', label: 'Tragos' }, { id: 'cervezas', label: 'Cervezas' }, { id: 'shots', label: 'Shots' },
  { id: 'sin_alcohol', label: 'Sin alcohol' }, { id: 'botellas', label: 'Botellas' },
];
const STATION_KEY = 'mc-bar-station';
const newRef = () => crypto.randomUUID();

/**
 * Barra (plan 13 · C.4): tocar productos → (opcional) escanear el QR del cliente para usar su saldo →
 * cobrar. Lo que no cubre el saldo se cobra en efectivo o con QR de Mercado Pago.
 */
export default function BarApp() {
  const products = useDB((db) => db.products.filter((p) => p.active), []);
  const [station, setStation] = useState(() => { try { return localStorage.getItem(STATION_KEY) || 'Barra principal'; } catch { return 'Barra principal'; } });
  const [client, setClient] = useState<BarClient | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<'efectivo' | 'qr_mp'>('efectivo');
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState(newRef);
  const [last, setLast] = useState('');

  const items = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => ({ p: products.find((x) => x.id === id)!, q })).filter((i) => i.p), [cart, products]);
  const total = items.reduce((a, i) => a + i.p.price * i.q, 0);
  const split = splitCharge(total, client?.walletId ? client.balance : null);

  function add(id: string, d: number) { setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) })); setLast(''); }
  async function identify(raw: string) {
    const r = await bar.lookup(raw);
    if (!r.ok) return toast(r.error, 'bad');
    setClient(r.value);
    if (!r.value.walletId) toast(`${r.value.name} no tiene saldo de barra: se cobra todo aparte.`);
  }
  async function charge() {
    setBusy(true);
    const r = await bar.charge({ walletId: client?.walletId ?? null, items: items.map((i) => ({ productId: i.p.id, quantity: i.q })), method, station, ref });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');   // se mantiene la referencia: reintentar no cobra dos veces
    const s = r.value;
    setLast(`Cobrado ${money(s.total)}${s.fromWallet ? ` · ${money(s.fromWallet)} del saldo` : ''}${s.extra ? ` · ${money(s.extra)} en ${method === 'efectivo' ? 'efectivo' : 'QR de MP'}` : ''}${s.balance !== null && client?.walletId ? ` · le quedan ${money(s.balance)}` : ''}`);
    try { navigator.vibrate?.(60); } catch { /* sin vibración */ }
    setCart({}); setClient(null); setRef(newRef());
  }

  return (
    <StaffShell
      title={station}
      perm="bar.charge"
      right={<button type="button" className="text-xs text-muted underline" onClick={() => { const s = prompt('Nombre de esta barra', station)?.trim(); if (s) { setStation(s); try { localStorage.setItem(STATION_KEY, s); } catch { /* */ } } }}>Cambiar barra</button>}
    >
      <div className="grid items-start gap-4 pb-28 lg:grid-cols-[1.4fr_1fr] lg:pb-0">
        <Card className="lg:col-start-2 lg:row-start-1">
          <CardTitle right={client && <Button size="sm" variant="ghost" onClick={() => setClient(null)}>Quitar</Button>}>Cliente</CardTitle>
          {client ? (
            <>
              <b className="text-lg">{client.name}</b>
              <div className="text-xs text-faint">{client.type}{client.seatRole ? ` · ${client.seatRole === 'titular' ? 'titular de mesa' : 'invitado de mesa'}` : ''}</div>
              {client.walletId ? (
                <div className="mt-3">
                  <div className="text-xs text-muted">{client.seatRole ? 'Saldo compartido de la mesa' : 'Saldo disponible'}</div>
                  <div className="num text-3xl font-semibold">{money(client.balance ?? 0)}</div>
                  {client.initial ? <div className="mt-1.5"><Progress value={client.balance ?? 0} max={client.initial} /></div> : null}
                </div>
              ) : <div className="mt-2"><Badge>Sin saldo de barra</Badge></div>}
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">Para cobrar con su saldo, escaneá el QR de su entrada. Sin QR, se cobra todo aparte.</p>
              <Scanner onScan={identify} label="Escanear QR del cliente" />
            </div>
          )}
        </Card>

        <Card className="lg:col-start-1 lg:row-span-3 lg:row-start-1">
          {!products.length && <Empty>No hay productos en la carta. Un dueño los carga en Panel → Precios de la barra.</Empty>}
          {CATEGORIES.map((c) => {
            const ps = products.filter((p) => p.category === c.id);
            if (!ps.length) return null;
            return (
              <div key={c.id} className="mb-4 last:mb-0">
                <h2 className="mb-2 text-sm font-semibold text-muted">{c.label}</h2>
                <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,140px),1fr))]">
                  {ps.map((p) => (
                    <button key={p.id} type="button" onClick={() => add(p.id, 1)}
                      className="flex min-h-[84px] cursor-pointer flex-col gap-1 rounded-[var(--radius-box)] border border-line-strong bg-surface-2 p-3 text-left hover:border-chrome/60 active:scale-[.98]">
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

        <Card className="lg:col-start-2">
          <CardTitle>Pedido</CardTitle>
          {items.length ? items.map((i) => (
            <ListRow key={i.p.id}>
              <span className="min-w-0 truncate">{i.q} × {i.p.name}</span>
              <span className="flex items-center gap-1">
                <span className="num text-sm">{money(i.p.price * i.q)}</span>
                <button type="button" aria-label={`Sacar un ${i.p.name}`} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-surface-2" onClick={() => add(i.p.id, -1)}>−</button>
              </span>
            </ListRow>
          )) : <p className="text-sm text-muted">Tocá los productos para armar el pedido.</p>}
          {total > 0 && (
            <div className="mt-3 flex flex-col gap-1 text-sm">
              <div className="flex justify-between"><span>Total</span><b className="num">{money(total)}</b></div>
              {split.fromWallet > 0 && <div className="flex justify-between text-muted"><span>Del saldo</span><span className="num">− {money(split.fromWallet)}</span></div>}
              {split.extra > 0 && (
                <>
                  <div className="flex justify-between font-semibold"><span>A cobrar aparte</span><span className="num">{money(split.extra)}</span></div>
                  <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Medio de pago">
                    {(['efectivo', 'qr_mp'] as const).map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
                        className={`min-h-11 cursor-pointer rounded-[var(--radius-ctl)] border text-sm font-semibold ${method === m ? 'border-chrome bg-chrome/10' : 'border-line-strong'}`}>
                        {m === 'efectivo' ? 'Efectivo' : 'QR de MP'}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {last && <p role="status" className="mt-3 rounded-[var(--radius-ctl)] bg-ok-soft px-3 py-2 text-sm font-semibold text-ok-ink">{last}</p>}
        </Card>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] backdrop-blur-sm lg:static lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0">
        <Button variant="primary" size="lg" className="w-full" disabled={!total} loading={busy} onClick={charge}>
          {total ? `Cobrar ${money(total)}` : 'Elegí productos'}
        </Button>
      </div>
    </StaffShell>
  );
}
