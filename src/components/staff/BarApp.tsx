import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useDB, useSession } from '@/lib/data';
import { bar, perkDiscount, type BarClient, type BarMethod, type BarPerk } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';
import { BAR_CATEGORIES, barCategoryLabel } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { EmptyState, Field, Modal, StatusPill } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { toast } from '@/components/ui/toast';
import { Scanner } from './Scanner';
import { usePrompt } from '@/components/ui/useConfirm';
import { MENU_ITEM, StaffShell } from './StaffShell';
import { useFullscreen, useWakeLock } from './appMode';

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
  const session = useSession();
  const products = useMemo(() => db.products.filter((p) => p.active), [db.products]);
  const { prompt: askName, dialog: nameDialog } = usePrompt();
  const [station, setStation] = useState(() => { try { return localStorage.getItem(STATION_KEY) || 'Barra 1'; } catch { return 'Barra 1'; } });
  const [cart, setCart] = useState<Record<string, number>>({});
  const [client, setClient] = useState<BarClient | null>(null);
  const [dniOk, setDniOk] = useState(false);
  const [perk, setPerk] = useState<BarPerk | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ ref: string; text: string; at: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const saleRef = useRef(newRef());
  const scannerDialog = useRef<HTMLDialogElement>(null);
  const pending = useSyncExternalStore(bar.subscribe, bar.pending, () => 0);
  const review = useSyncExternalStore(bar.subscribe, bar.reviewCount, () => 0);
  const [online, setOnline] = useState(true);
  useWakeLock(true);
  useEffect(() => { bar.bindUser(session.user?.id ?? null); }, [session.user]);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    on(); window.addEventListener('online', on); window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);
  // "Deshacer" disponible 60 s.
  useEffect(() => { if (!last) return; const id = setTimeout(() => setLast(null), 60_000); return () => clearTimeout(id); }, [last]);
  useEffect(() => {
    const dialog = scannerDialog.current;
    if (!dialog) return;
    if (scanning && !dialog.open) dialog.showModal();
    if (!scanning && dialog.open) dialog.close();
  }, [scanning]);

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
  // El QR fijo del mail se puede reenviar o capturar: para gastar saldo hay que ver el DNI.
  const needsDni = !!client?.fijo && fromWallet > 0 && !dniOk;

  function add(id: string, d: number) { if (busy) return; saleRef.current = newRef(); setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) })); }
  function reset() { saleRef.current = newRef(); setCart({}); setClient(null); setPerk(null); setDniOk(false); }

  async function identify(raw: string) {
    setScanning(false);
    const r = await bar.lookup(raw);
    if (!r.ok) return toast(r.error, 'bad');
    saleRef.current = newRef();
    setClient(r.value);
    setDniOk(false);
    setPerk(null);
    if (!r.value.walletId && !r.value.perks.length) toast(`${r.value.name} no tiene saldo ni beneficios: se cobra todo aparte.`);
  }

  async function charge(method: BarMethod) {
    if (!lines.length) return;
    setBusy(true);
    // La misma venta conserva su referencia si una respuesta se corta y el operador reintenta.
    const ref = saleRef.current;
    const r = await bar.charge({ walletId: client?.walletId ?? null, total: lines.reduce((a, l) => a + l.p.price * l.q, 0), items: lines.map((l) => ({ productId: l.p.id, quantity: l.q })), method, station, ref, perkId: perk?.linkId ?? null });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    const s = r.value;
    const text = s.queued
      ? `Registrado sin señal · ${money(total)} en ${METHOD_LABEL[method]} (se sube solo)`
      : `Listo ${money(s.total)}${s.discount ? ` · beneficio −${money(s.discount)}` : ''}${s.fromWallet ? ` · saldo −${money(s.fromWallet)}` : ''}${s.extra ? ` · ${money(s.extra)} en ${METHOD_LABEL[method]}` : ''}${s.balance !== null && client?.walletId ? ` · le quedan ${money(s.balance)}` : ''}`;
    setLast({ ref, text, at: Date.now() });
    try { navigator.vibrate?.(60); } catch { /* */ }
    reset();
  }

  async function undo() {
    if (!last) return;
    const r = await bar.undo(last.ref);
    if (r.ok) { toast('Venta deshecha'); setLast(null); } else toast(r.error, 'bad');
  }

  const count = lines.reduce((a, l) => a + l.q, 0);
  const perkText = (p: BarPerk) => p.kind === 'producto' ? `${p.quantity} × ${p.productName} gratis` : `${p.pct ? `${p.pct}%` : money(p.amount ?? 0)} off${p.category ? ` en ${barCategoryLabel(p.category)}` : ''}`;

  return (
    <StaffShell
      title={station}
      perm="bar.charge"
      status={<StatusPill tone={online ? 'ok' : 'warn'}>{online ? 'Con señal' : 'Sin señal'}{pending ? ` · ${pending} por subir` : ''}</StatusPill>}
      menu={<>
        <FullscreenItem />
        <button type="button" className={MENU_ITEM} onClick={() => setClosing(true)}>Cierre de caja</button>
        <button type="button" className={MENU_ITEM} onClick={async () => { const s = await askName('Nombre de la barra', 'Cómo se llama esta barra', station); if (s) { setStation(s); try { localStorage.setItem(STATION_KEY, s); } catch { /* */ } } }}>Cambiar nombre de la barra</button>
      </>}
    >
      <div className="grid items-start gap-6 pb-[var(--dock,240px)] lg:grid-cols-[1fr_360px] lg:pb-0">
        {/* Carta: es lo único que se toca en cada venta, ocupa la pantalla */}
        <div className="flex flex-col gap-5">
          {review > 0 && (
            <div role="status" className="flex items-start justify-between gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2.5 text-sm font-semibold text-warn-ink">
              <span>{review === 1 ? 'Una venta quedó sin resolver' : `${review} ventas quedaron sin resolver`} (no se pudo cargar o deshacer sola): anotala y avisale a un dueño.</span>
              <button type="button" className="min-h-11 shrink-0 cursor-pointer px-2 underline underline-offset-4" onClick={() => bar.clearReview()}>Entendido</button>
            </div>
          )}
          {!products.length && <EmptyState title="La carta está vacía">Un dueño la carga en Panel → Barra: carta y ventas.</EmptyState>}
          {categories.map((c) => (
            <section key={c} aria-labelledby={`cat-${c}`}>
              <h2 id={`cat-${c}`} className="mb-2 text-[13px] font-semibold tracking-wide text-muted uppercase">{barCategoryLabel(c)}</h2>
              <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,170px),1fr))]">
                {products.filter((p) => p.category === c).map((p) => {
                  const q = cart[p.id] ?? 0;
                  return (
                    <button key={p.id} type="button" onClick={() => add(p.id, 1)} aria-label={`${p.name}, ${money(p.price)}${q ? `, ${q} en el pedido` : ''}`}
                      className={`relative flex min-h-[88px] cursor-pointer flex-col justify-between gap-2 rounded-[var(--radius-ctl)] p-3 text-left transition-colors duration-150 active:bg-surface-3 ${q ? 'bg-chrome/15 ring-2 ring-chrome ring-inset' : 'bg-surface hover:bg-surface-2'}`}>
                      <span className="pr-9 text-[17px] leading-tight font-semibold">{p.name}</span>
                      <span className="num text-[15px] text-muted">{money(p.price)}</span>
                      {q ? <span className="num absolute top-2.5 right-2.5 grid min-w-8 place-items-center rounded-full bg-chrome px-1.5 py-0.5 text-base font-bold text-on-chrome">{q}</span> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {/* Ticket y cobro: abajo fijo en el celular, columna en la compu */}
        <aside aria-label="Pedido y cobro" className="fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] lg:sticky lg:top-20 lg:rounded-[var(--radius-box)] lg:border lg:pb-4">
          {last && (
            <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-ok-soft px-3 py-2 text-sm font-semibold text-ok-ink">
              <span className="min-w-0">{last.text}</span>
              <button type="button" className="min-h-11 shrink-0 cursor-pointer rounded-[var(--radius-ctl)] border border-ok/50 px-4 font-semibold hover:bg-ok/10" onClick={undo}>Deshacer</button>
            </div>
          )}

          {client && (
            <div className="mb-3 border-b border-line pb-3">
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate"><b>{client.name}</b>{client.walletId && <span className="num text-muted"> · saldo {money(client.balance ?? 0)}</span>}</p>
                <button type="button" className="min-h-10 shrink-0 cursor-pointer px-1 text-sm text-muted underline underline-offset-4" onClick={() => { saleRef.current = newRef(); setClient(null); setPerk(null); setDniOk(false); }}>Quitar</button>
              </div>
              {client.fijo && client.walletId && (
                <label className="mt-2 flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2 text-sm font-semibold text-warn-ink">
                  <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={dniOk} onChange={(e) => setDniOk(e.target.checked)} />
                  <span>QR del mail (no cambia): pedí el DNI físico{client.dni ? <> y confirmá que termina en <b className="num">{client.dni.slice(-3)}</b></> : ''}.</span>
                </label>
              )}
              {client.perks.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {client.perks.map((p) => (
                    <button key={p.linkId} type="button" aria-pressed={perk?.linkId === p.linkId} onClick={() => { saleRef.current = newRef(); setPerk(perk?.linkId === p.linkId ? null : p); }}
                      className={`min-h-10 cursor-pointer rounded-full border px-3 text-sm ${perk?.linkId === p.linkId ? 'border-chrome bg-chrome text-on-chrome font-semibold' : 'border-line-strong text-ink'}`}>
                      {perk?.linkId === p.linkId ? 'Usando · ' : 'Usar · '}{perkText(p)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mb-2 flex items-center justify-between gap-2 whitespace-nowrap">
            {!client ? (
              <button type="button" onClick={() => setScanning(true)} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong px-3 text-sm font-semibold hover:bg-surface-2">
                <Icon name="scan" size={18} /> QR del cliente
              </button>
            ) : <span />}
            {lines.length > 0 && <button type="button" onClick={reset} className="min-h-11 cursor-pointer px-2 text-sm text-muted underline underline-offset-4">Vaciar pedido</button>}
          </div>

          {lines.length > 0 && (
            <ul className="mb-2 max-h-32 overflow-y-auto lg:max-h-none">
              {lines.map((l) => (
                <li key={l.p.id} className="flex items-center justify-between gap-2 text-[16px]">
                  <span className="min-w-0 truncate"><span className="num font-semibold">{l.q}×</span> {l.p.name}</span>
                  <span className="flex shrink-0 items-center">
                    <span className="num text-muted">{money(l.p.price * l.q)}</span>
                    <button type="button" aria-label={`Sacar un ${l.p.name}`} className="grid size-10 cursor-pointer place-items-center rounded-full text-xl text-muted hover:bg-surface-2 hover:text-ink" onClick={() => add(l.p.id, -1)}>−</button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="mb-3 flex items-end justify-between gap-3 whitespace-nowrap">
            <div className="flex flex-col items-start">
              <span className="text-sm text-muted">{count ? (fromWallet || discount ? 'A cobrar' : `${count} ${count === 1 ? 'ítem' : 'ítems'}`) : 'Total'}</span>
              {(discount > 0 || fromWallet > 0) && <span className="num text-xs text-muted">{money(total)}{discount ? ` − benef. ${money(discount)}` : ''}{fromWallet ? ` − saldo ${money(fromWallet)}` : ''}</span>}
            </div>
            <b className="num text-[32px] leading-none font-bold [font-stretch:110%]">{money(toPay)}</b>
          </div>

          {toPay > 0 || !lines.length ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" className="h-16 text-lg" disabled={!lines.length || needsDni} loading={busy} onClick={() => charge('efectivo')}>Efectivo</Button>
              <Button variant="primary" className="h-16 text-lg" disabled={!lines.length || needsDni} loading={busy} onClick={() => charge('qr_mp')}>Transferencia</Button>
            </div>
          ) : (
            <Button variant="primary" className="h-16 w-full text-lg" loading={busy} onClick={() => charge('efectivo')}>Listo · lo cubre {discount && !fromWallet ? 'el beneficio' : 'su saldo'}</Button>
          )}
        </aside>
      </div>

      <dialog
        ref={scannerDialog}
        aria-label="Escanear QR del cliente"
        onClose={() => setScanning(false)}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink backdrop:bg-black/70 open:flex open:flex-col"
      >
        {scanning && <div className="flex min-h-0 flex-1 flex-col p-4">
          <p className="mb-3 text-center text-lg font-semibold">Escaneá el QR de la entrada o del beneficio</p>
          <div className="min-h-0 flex-1"><Scanner onScan={identify} fill /></div>
          <Button variant="secondary" size="lg" className="mt-3" onClick={() => setScanning(false)}>Cancelar</Button>
        </div>}
      </dialog>
      <CloseModal open={closing} station={station} onClose={() => setClosing(false)} />
      {nameDialog}
    </StaffShell>
  );
}

function FullscreenItem() {
  const fs = useFullscreen();
  if (fs.full || !fs.can) return null;
  return <button type="button" className={MENU_ITEM} onClick={fs.enter}>Pantalla completa</button>;
}

function CloseModal({ open, station, onClose }: { open: boolean; station: string; onClose: () => void }) {
  const [counted, setCounted] = useState(0);
  const [busy, setBusy] = useState(false);
  const [zeroOk, setZeroOk] = useState(false);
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
          <p className="text-sm text-muted">Contá el efectivo de esta barra y cargalo. Se compara con las ventas en efectivo registradas desde el último cierre. Las ventas sin señal que se suban después entran en el próximo cierre.</p>
          <Field label="Efectivo contado"><MoneyInput id="close-cash" className="input num" value={counted} onChange={(e) => setCounted(Number(e.target.value))} /></Field>
          {counted === 0 && (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2 text-sm font-semibold text-warn-ink">
              <input type="checkbox" className="mt-0.5 shrink-0" checked={zeroOk} onChange={(e) => setZeroOk(e.target.checked)} />
              <span>Conté y no hay efectivo en la caja ($0).</span>
            </label>
          )}
          <Button variant="primary" loading={busy} disabled={counted === 0 && !zeroOk} onClick={close}>Cerrar caja</Button>
        </>
      )}
    </Modal>
  );
}
