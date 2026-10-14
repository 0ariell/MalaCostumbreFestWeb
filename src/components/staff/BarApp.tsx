import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useDB } from '@/lib/data';
import { bar, perkDiscount, type BarClient, type BarMethod, type BarPerk } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';
import { BAR_CATEGORIES, barCategoryLabel } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, Field, Modal } from '@/components/ui/primitives';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { toast } from '@/components/ui/toast';
import { Scanner } from './Scanner';
import { StaffShell } from './StaffShell';
import { AppModeButton, useWakeLock } from './appMode';

/**
 * Barra simple (plan 14 · §8): tocar lo que se llevó → Efectivo o Transferencia → listo.
 * Solo para contabilizar (el cliente paga al alias o en efectivo). Con QR: usar el saldo de su
 * consumición (como descuento) o un beneficio; lo que falta se paga aparte. Funciona sin señal.
 */
const STATION_KEY = 'mc-bar-station';
const newRef = () => crypto.randomUUID();
const METHOD_LABEL: Record<BarMethod, string> = { efectivo: 'Efectivo', qr_mp: 'Transferencia' };

export default function BarApp() {
  const db = useDB();
  const products = useMemo(() => db.products.filter((p) => p.active), [db.products]);
  const [station, setStation] = useState(() => { try { return localStorage.getItem(STATION_KEY) || 'Barra 1'; } catch { return 'Barra 1'; } });
  const [cart, setCart] = useState<Record<string, number>>({});
  const [client, setClient] = useState<BarClient | null>(null);
  const [perk, setPerk] = useState<BarPerk | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ ref: string; text: string; at: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const pending = useSyncExternalStore(bar.subscribe, bar.pending, () => 0);
  const [online, setOnline] = useState(true);
  useWakeLock(true);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    on(); window.addEventListener('online', on); window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);
  // "Deshacer" disponible 60 s.
  useEffect(() => { if (!last) return; const id = setTimeout(() => setLast(null), 60_000); return () => clearTimeout(id); }, [last]);

  const categories = useMemo(() => {
    const ids = [...new Set(products.map((p) => p.category))];
    const order = BAR_CATEGORIES.map((c) => c.id);
    return ids.sort((a, b) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)));
  }, [products]);
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => ({ p: products.find((x) => x.id === id)!, q })).filter((l) => l.p);
  const total = lines.reduce((a, l) => a + l.p.price * l.q, 0);
  const discount = perkDiscount(perk, lines.map((l) => ({ productId: l.p.id, category: l.p.category, price: l.p.price, quantity: l.q })));
  const afterDiscount = Math.max(total - discount, 0);
  const fromWallet = client?.walletId ? Math.min(client.balance ?? 0, afterDiscount) : 0;
  const toPay = afterDiscount - fromWallet;

  function add(id: string, d: number) { setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) })); }
  function reset() { setCart({}); setClient(null); setPerk(null); }

  async function identify(raw: string) {
    setScanning(false);
    const r = await bar.lookup(raw);
    if (!r.ok) return toast(r.error, 'bad');
    setClient(r.value);
    setPerk(null);
    if (!r.value.walletId && !r.value.perks.length) toast(`${r.value.name} no tiene saldo ni beneficios: se cobra todo aparte.`);
  }

  async function charge(method: BarMethod) {
    if (!lines.length) return;
    setBusy(true);
    const ref = newRef();
    const r = await bar.charge({ walletId: client?.walletId ?? null, items: lines.map((l) => ({ productId: l.p.id, quantity: l.q })), method, station, ref, perkId: perk?.linkId ?? null });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    const s = r.value;
    const text = s.queued
      ? `Registrado sin señal · ${money(total)} en ${METHOD_LABEL[method]} (se sube solo)`
      : `✓ ${money(s.total)}${s.discount ? ` · beneficio −${money(s.discount)}` : ''}${s.fromWallet ? ` · saldo −${money(s.fromWallet)}` : ''}${s.extra ? ` · ${money(s.extra)} en ${METHOD_LABEL[method]}` : ''}${s.balance !== null && client?.walletId ? ` · le quedan ${money(s.balance)}` : ''}`;
    setLast({ ref, text, at: Date.now() });
    try { navigator.vibrate?.(60); } catch { /* */ }
    reset();
  }

  async function undo() {
    if (!last) return;
    const r = await bar.undo(last.ref);
    if (r.ok) { toast('Venta deshecha'); setLast(null); } else toast(r.error, 'bad');
  }

  return (
    <StaffShell
      title={station}
      perm="bar.charge"
      right={
        <span className="flex flex-wrap items-center gap-2">
          <span className={`text-xs font-semibold ${online ? 'text-ok-ink' : 'text-warn-ink'}`}>● {online ? 'Con señal' : 'Sin señal'}{pending ? ` · ${pending} por subir` : ''}</span>
          <AppModeButton />
          <button type="button" className="min-h-11 px-2 text-xs text-muted underline" onClick={() => { const s = prompt('Nombre de esta barra', station)?.trim(); if (s) { setStation(s); try { localStorage.setItem(STATION_KEY, s); } catch { /* */ } } }}>Cambiar barra</button>
        </span>
      }
    >
      <div className="grid items-start gap-4 pb-48 lg:grid-cols-[1.5fr_1fr] lg:pb-0">
        <div className="flex flex-col gap-4">
          {!products.length && <Card><Empty>No hay productos en la carta. Un dueño los carga en Panel → Precios de la barra.</Empty></Card>}
          {categories.map((c) => (
            <section key={c}>
              <h2 className="mb-2 text-sm font-semibold text-muted">{barCategoryLabel(c)}</h2>
              <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr))]">
                {products.filter((p) => p.category === c).map((p) => (
                  <button key={p.id} type="button" onClick={() => add(p.id, 1)}
                    className={`relative flex min-h-[84px] cursor-pointer flex-col justify-between gap-1 rounded-[var(--radius-box)] border p-3 text-left active:scale-[.98] ${cart[p.id] ? 'border-chrome bg-chrome/10' : 'border-line-strong bg-surface-2'}`}>
                    <b className="leading-tight font-semibold">{p.name}</b>
                    <span className="num text-muted">{money(p.price)}</span>
                    {cart[p.id] ? <span className="num absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-chrome text-base font-bold text-on-chrome">{cart[p.id]}</span> : null}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="flex flex-col gap-4 lg:sticky lg:top-20">
          <Card>
            <CardTitle right={lines.length ? <Button size="sm" variant="ghost" onClick={reset}>Vaciar</Button> : null}>Pedido</CardTitle>
            {lines.length ? lines.map((l) => (
              <div key={l.p.id} className="flex items-center justify-between gap-2 border-b border-line py-1.5 last:border-0">
                <span className="min-w-0 truncate">{l.q} × {l.p.name}</span>
                <span className="flex items-center gap-1">
                  <span className="num text-sm">{money(l.p.price * l.q)}</span>
                  <button type="button" aria-label={`Sacar un ${l.p.name}`} className="grid size-11 cursor-pointer place-items-center rounded-full text-xl hover:bg-surface-2" onClick={() => add(l.p.id, -1)}>−</button>
                </span>
              </div>
            )) : <p className="text-sm text-muted">Tocá lo que se lleva.</p>}
            {last && (
              <div role="status" className="mt-3 flex items-center justify-between gap-2 rounded-[var(--radius-ctl)] bg-ok-soft px-3 py-2 text-sm font-semibold text-ok-ink">
                <span>{last.text}</span>
                <button type="button" className="min-h-9 shrink-0 cursor-pointer underline" onClick={undo}>Deshacer</button>
              </div>
            )}
          </Card>

          <Card>
            <CardTitle right={client ? <Button size="sm" variant="ghost" onClick={() => { setClient(null); setPerk(null); }}>Quitar</Button> : null}>Consumición o beneficio</CardTitle>
            {client ? (
              <>
                <b className="text-lg">{client.name}</b>
                <p className="text-xs text-faint">{client.type}</p>
                {client.walletId && <p className="mt-2 num text-2xl font-bold">{money(client.balance ?? 0)} <span className="text-sm font-normal text-muted">de saldo</span></p>}
                {client.perks.map((p) => (
                  <button key={p.linkId} type="button" onClick={() => setPerk(perk?.linkId === p.linkId ? null : p)}
                    className={`mt-2 flex w-full min-h-12 cursor-pointer items-center justify-between rounded-[var(--radius-ctl)] border px-3 text-left text-sm ${perk?.linkId === p.linkId ? 'border-chrome bg-chrome/10' : 'border-line-strong'}`}>
                    <span>{p.kind === 'producto' ? `${p.quantity} × ${p.productName} gratis` : `${p.pct ? `${p.pct}%` : money(p.amount ?? 0)} de descuento${p.category ? ` en ${barCategoryLabel(p.category)}` : ''}`}</span>
                    <Badge tone={perk?.linkId === p.linkId ? 'ok' : 'vio'}>{perk?.linkId === p.linkId ? 'Usando' : 'Usar'}</Badge>
                  </button>
                ))}
              </>
            ) : scanning ? (
              <Scanner onScan={identify} label="Cerrar" />
            ) : (
              <Button className="w-full" onClick={() => setScanning(true)}>🎟️ Escanear QR del cliente</Button>
            )}
            <p className="mt-2 text-[13px] text-muted">Solo si tiene consumición incluida o un beneficio. Si no, cobrá directo.</p>
          </Card>

          <Button variant="ghost" onClick={() => setClosing(true)}>Cierre de caja</Button>
        </div>
      </div>

      {/* Total y cobro, siempre a mano */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] backdrop-blur-sm lg:static lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0">
        <div className="mx-auto flex max-w-6xl flex-col gap-2">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted">{discount ? `Beneficio −${money(discount)} · ` : ''}{fromWallet ? `Saldo −${money(fromWallet)}` : ''}</span>
            <span><span className="text-muted">{fromWallet || discount ? 'A cobrar ' : 'Total '}</span><b className="num text-2xl">{money(toPay)}</b></span>
          </div>
          {toPay > 0 || !lines.length ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" size="lg" disabled={!lines.length} loading={busy} onClick={() => charge('efectivo')}>💵 Efectivo</Button>
              <Button variant="primary" size="lg" disabled={!lines.length} loading={busy} onClick={() => charge('qr_mp')}>📲 Transferencia</Button>
            </div>
          ) : (
            <Button variant="primary" size="lg" loading={busy} onClick={() => charge('efectivo')}>Listo · lo cubre {discount && !fromWallet ? 'el beneficio' : 'su saldo'}</Button>
          )}
        </div>
      </div>
      <CloseModal open={closing} station={station} onClose={() => setClosing(false)} />
    </StaffShell>
  );
}

function CloseModal({ open, station, onClose }: { open: boolean; station: string; onClose: () => void }) {
  const [counted, setCounted] = useState(0);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ systemCash: number; countedCash: number; difference: number } | null>(null);
  async function close() {
    setBusy(true);
    const r = await bar.close(station, counted);
    setBusy(false);
    if (r.ok) setRes(r.value); else toast(r.error, 'bad');
  }
  return (
    <Modal open={open} onClose={() => { setRes(null); onClose(); }} title={`Cierre de caja · ${station}`}>
      {res ? (
        <div className="flex flex-col gap-1 text-[15px]">
          <p>Sistema (efectivo): <b className="num">{money(res.systemCash)}</b></p>
          <p>Contado: <b className="num">{money(res.countedCash)}</b></p>
          <p className={res.difference === 0 ? 'text-ok-ink' : 'text-bad-ink'}>Diferencia: <b className="num">{res.difference > 0 ? '+' : ''}{money(res.difference)}</b></p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">Contá el efectivo de esta barra y cargalo. Se compara con lo que se registró en efectivo.</p>
          <Field label="Efectivo contado"><MoneyInput id="close-cash" className="input num" value={counted} onChange={(e) => setCounted(Number(e.target.value))} /></Field>
          <Button variant="primary" loading={busy} onClick={close}>Cerrar caja</Button>
        </>
      )}
    </Modal>
  );
}
