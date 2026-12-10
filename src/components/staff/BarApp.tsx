import { DeviceSync } from './DeviceSync';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import '@/styles/tw-app.css';
import '@/styles/staff.css';
import { useDB, useSession } from '@/lib/data';
import { bar, perkDiscount, type BarClient, type BarMe, type BarMethod, type BarPerk, type BarShift } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';
import { BAR_CATEGORIES, barCategoryLabel } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/LoadingState';
import { EmptyState, StatusPill } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/toast';
import { Scanner } from './Scanner';
import { MENU_ITEM, StaffShell } from './StaffShell';
import { useFullscreen, useWakeLock } from './appMode';
import { scanFeedback } from './feedback';
import { CloseShift } from './bar/CloseShift';
import { LeadBoard } from './bar/LeadBoard';
import { MySales } from './bar/MySales';
import { OpenShift } from './bar/OpenShift';
import { ReasonModal } from './bar/ReasonModal';
import { PairDialog } from './bar/PairDialog';
import { RemoteScanner } from './bar/RemoteScanner';
import { useBarLive } from './bar/useBarLive';
import { isNewer, parsePair, peersLabel, type LiveSale } from '@/lib/door/barLive';
import { useLiveRefresh } from '@/lib/realtime/changes';
import { stockLevel, stockText, type StockLeft } from '@/lib/domain/barControl';

/**
 * Barra simple (plan 14 · §8): tocar lo que se llevó → Efectivo o Transferencia → listo.
 * Solo para contabilizar (el cliente paga al alias o en efectivo). Con QR: usar el saldo de su
 * consumición (como descuento) o un beneficio; lo que falta se paga aparte. Funciona sin señal.
 * Cada barman cobra desde su propia caja: la abre con el fondo que le dieron y la cierra contando la plata a ciegas.
 */
const STATION_KEY = 'mc-bar-station';
const newRef = () => crypto.randomUUID();
const METHOD_LABEL: Record<BarMethod, string> = { efectivo: 'Efectivo', qr_mp: 'Transferencia' };

export default function BarApp() {
  const db = useDB();
  const session = useSession();
  const products = useMemo(() => db.products.filter((p) => p.active), [db.products]);
  const [lastStation] = useState(() => { try { return localStorage.getItem(STATION_KEY) || 'Barra 1'; } catch { return 'Barra 1'; } });
  const [shift, setShift] = useState<BarShift | null>(null);
  const [me, setMe] = useState<BarMe | null>(null);
  const [ready, setReady] = useState(false);
  const [salesOpen, setSalesOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [undoLast, setUndoLast] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [client, setClient] = useState<BarClient | null>(null);
  const [perk, setPerk] = useState<BarPerk | null>(null);
  const [scanning, setScanning] = useState(false);
  // Alto del widget de cobro: la carta deja ese espacio abajo para que nada quede tapado.
  const [dockEl, dock] = useState<HTMLElement | null>(null);
  const [dockH, setDockH] = useState(240);
  useEffect(() => {
    if (!dockEl) return;
    const ro = new ResizeObserver(() => setDockH(dockEl.offsetHeight));
    ro.observe(dockEl);
    return () => ro.disconnect();
  }, [dockEl]);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ ref: string; text: string; at: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [scanMode, setScanMode] = useState<'cliente' | 'vincular'>('cliente');
  const [remote, setRemote] = useState<string | null>(null);
  const station = shift?.station ?? lastStation;
  const saleRef = useRef(newRef());
  const scannerDialog = useRef<HTMLDialogElement>(null);
  const pending = useSyncExternalStore(bar.subscribe, bar.pending, () => 0);
  const review = useSyncExternalStore(bar.subscribe, bar.reviewCount, () => 0);
  const storageProblem = useSyncExternalStore(bar.subscribe, bar.storageProblem, () => '');
  const [online, setOnline] = useState(true);
  useWakeLock(true);
  useEffect(() => {
    bar.bindUser(session.user?.id ?? null);
    setShift(bar.shift()); setMe(bar.me());
    return bar.subscribe(() => { setShift(bar.shift()); setMe(bar.me()); });
  }, [session.user]);
  // La caja y los pedidos se vuelven a pedir al servidor cada tanto: así un pedido resuelto o una caja cerrada por el encargado se nota.
  const refresh = useCallback(async () => { const r = await bar.refreshMe(); setReady(true); return r; }, []);
  useEffect(() => {
    if (!session.user) return;
    void refresh();
    const early = setTimeout(() => setReady(true), 4000);
    return () => { clearTimeout(early); };
  }, [session.user, refresh]);
  // En vivo: un pedido resuelto, una caja cerrada o un precio nuevo se nota al instante (respaldo cada 30 s sin señal).
  useLiveRefresh(['bar_shifts', 'bar_void_requests', 'bar_products', 'bar_closings'], () => { if (session.user && navigator.onLine) void refresh(); }, 30_000);
  // Stock en vivo: "Quedan 3" o "Agotado" en los productos que se cuentan (se actualiza con cada venta y cada conteo).
  const [stock, setStock] = useState<Record<string, StockLeft>>({});
  const loadStock = useCallback(async () => { const r = await bar.stockLeft(); if (r.ok) setStock(r.value); }, []);
  useEffect(() => { if (session.user) void loadStock(); }, [session.user, loadStock]);
  useLiveRefresh(['bar_sales', 'bar_stock_counts', 'bar_products'], () => { if (session.user && navigator.onLine) void loadStock(); }, 30_000);
  useEffect(() => { if (online && session.user) void refresh(); }, [online, session.user, refresh]);
  // Avisa cuando el encargado resolvió un pedido, o cuando le llega uno nuevo a un encargado.
  const seen = useRef<{ status: Map<string, string>; toResolve: number } | null>(null);
  useEffect(() => {
    if (!me) return;
    const prev = seen.current;
    if (prev) {
      for (const r of me.requests) {
        const before = prev.status.get(r.id);
        if (before === 'pendiente' && r.status === 'aprobada') toast(`El encargado aprobó deshacer la venta de ${money(r.total)}.`);
        if (before === 'pendiente' && r.status === 'rechazada') toast(`El encargado no aprobó deshacer la venta de ${money(r.total)}${r.note ? `: ${r.note}` : '.'}`, 'bad');
      }
      if (me.lead && me.toResolve > prev.toResolve) { toast('Hay un pedido nuevo para resolver.'); try { navigator.vibrate?.(120); } catch { /* */ } }
    }
    seen.current = { status: new Map(me.requests.map((r) => [r.id, r.status])), toResolve: me.toResolve };
  }, [me]);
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

  // En vivo: el pedido en curso se comparte con los otros equipos de esta caja (celular que escanea, otra pantalla).
  const saleAt = useRef(0);
  const remoteKey = useRef('');
  const keyOf = (c: Record<string, number>, cl: BarClient | null, perkId: string | null, ref: string) => JSON.stringify([Object.entries(c).filter(([, q]) => q > 0).sort(), cl?.ticketId ?? null, cl?.balance ?? null, perkId, ref]);
  const live = useBarLive({
    shiftId: shift?.id ?? null, role: 'caja', name: station,
    current: () => ({ cart, client, perkId: perk?.linkId ?? null, ref: saleRef.current, at: saleAt.current, from: '' }),
    onSale: (s: LiveSale) => {
      if (busy || !isNewer(s, { at: saleAt.current, from: live.me }, live.me)) return;
      saleAt.current = s.at; saleRef.current = s.ref as ReturnType<typeof newRef>;
      const nextPerk = s.client?.perks.find((p) => p.linkId === s.perkId) ?? null;
      remoteKey.current = keyOf(s.cart, s.client, nextPerk?.linkId ?? null, s.ref);
      setCart(s.cart); setClient(s.client); setPerk(nextPerk);
      if (s.client && s.client.ticketId !== client?.ticketId) { try { navigator.vibrate?.(60); } catch { /* */ } }
    },
    onDone: (text) => setLast({ ref: '', text, at: Date.now() }),
  });
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const key = keyOf(cart, client, perk?.linkId ?? null, saleRef.current);
    if (key === remoteKey.current) return;
    remoteKey.current = key;
    saleAt.current = Date.now();
    live.publish({ cart, client, perkId: perk?.linkId ?? null, ref: saleRef.current, at: saleAt.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, client, perk]);
  const liveLabel = live.status === 'conectado' ? peersLabel(live.peers, 'caja') : null;

  function add(id: string, d: number) { if (busy) return; saleRef.current = newRef(); setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) })); }
  function reset() { saleRef.current = newRef(); setCart({}); setClient(null); setPerk(null); }

  async function identify(raw: string) {
    setScanning(false);
    const pair = parsePair(raw);
    if (scanMode === 'vincular') {
      if (!pair) return toast('Ese no es el código de una caja. En la compu de la caja: menú → Conectar un celular.', 'bad');
      return setRemote(pair);
    }
    if (pair) return toast('Ese código es para conectar otro celular a una caja. Acá escaneá el QR del cliente.', 'bad');
    const r = await bar.lookup(raw);
    scanFeedback(r.ok);
    if (!r.ok) return toast(r.error, 'bad');
    saleRef.current = newRef();
    setClient(r.value);
    setPerk(null);
    if (!r.value.walletId && !r.value.perks.length) toast(`${r.value.name} no tiene saldo ni beneficios: se cobra todo aparte.`);
  }

  async function charge(method: BarMethod) {
    if (!lines.length || !shift) return;
    setBusy(true);
    // La misma venta conserva su referencia si una respuesta se corta y el operador reintenta.
    const ref = saleRef.current;
    const r = await bar.charge({ walletId: client?.walletId ?? null, total: lines.reduce((a, l) => a + l.p.price * l.q, 0), items: lines.map((l) => ({ productId: l.p.id, quantity: l.q })), method, station: shift.station, ref, perkId: perk?.linkId ?? null });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    const s = r.value;
    const text = s.queued
      ? `Registrado sin señal · ${money(total)} en ${METHOD_LABEL[method]} (se sube solo)`
      : `Listo ${money(s.total)}${s.discount ? ` · beneficio −${money(s.discount)}` : ''}${s.fromWallet ? ` · saldo −${money(s.fromWallet)}` : ''}${s.extra ? ` · ${money(s.extra)} en ${METHOD_LABEL[method]}` : ''}${s.balance !== null && client?.walletId ? ` · le quedan ${money(s.balance)}` : ''}`;
    setLast({ ref, text, at: Date.now() });
    live.done(text);
    try { navigator.vibrate?.(60); } catch { /* */ }
    reset();
  }

  async function undo(reason: string) {
    if (!last) return;
    const r = await bar.undo(last.ref, reason);
    if (!r.ok) return toast(r.error, 'bad');
    toast(r.value.status === 'pedido' ? 'Listo: se lo pedimos al encargado.' : 'Venta deshecha');
    setLast(null); setUndoLast(false);
    void refresh();
  }

  const count = lines.reduce((a, l) => a + l.q, 0);
  const perkText = (p: BarPerk) => p.kind === 'producto' ? `${p.quantity} × ${p.productName} gratis` : `${p.pct ? `${p.pct}%` : money(p.amount ?? 0)} off${p.category ? ` en ${barCategoryLabel(p.category)}` : ''}`;

  if (remote) return <RemoteScanner shiftId={remote} onExit={() => setRemote(null)} />;

  return (
    <StaffShell
      wide
      title={station}
      perm="bar.charge"
      status={<>
        <StatusPill tone={online ? 'ok' : 'warn'}>{online ? 'Con señal' : 'Sin señal'}{pending ? ` · ${pending} por subir` : ''}</StatusPill>
        {liveLabel && <StatusPill tone="ok">{liveLabel}</StatusPill>}
        {me?.lead && me.toResolve > 0 && (
          <button type="button" onClick={() => setBoardOpen(true)} className="min-h-9 cursor-pointer rounded-full bg-warn/20 px-3 text-sm font-bold text-warn-ink">{me.toResolve} {me.toResolve === 1 ? 'pedido' : 'pedidos'}</button>
        )}
      </>}
      menu={<>
        {shift && <DeviceSync area="barra" station={station} pending={pending + review} online={online} operator={session.user?.id} />}
        <FullscreenItem />
        {shift?.id && <button type="button" className={MENU_ITEM} onClick={() => setPairing(true)}>Conectar un celular</button>}
        {shift && <button type="button" className={MENU_ITEM} onClick={() => setSalesOpen(true)}>Mis ventas</button>}
        {me?.lead && <button type="button" className={MENU_ITEM} onClick={() => setBoardOpen(true)}>Cajas y pedidos{me.toResolve ? ` (${me.toResolve})` : ''}</button>}
        {shift && <button type="button" className={MENU_ITEM} onClick={() => setClosing(true)}>Cerrar mi caja</button>}
      </>}
    >
      {!shift ? (
        !ready ? (
          <LoadingState label="Buscando tu caja…" detail="Consultando si tenés una caja abierta." className="mx-auto max-w-md" />
        ) : (
          <>
            {review > 0 && <ReviewBanner count={review} />}
            <OpenShift station={lastStation} onOpen={async (name, float) => {
              const r = await bar.openShift(name, float);
              if (!r.ok) return r.error;
              try { localStorage.setItem(STATION_KEY, name.trim()); } catch { /* */ }
              void refresh();
              return null;
            }} />
            <div className="mx-auto mt-8 flex max-w-md flex-col gap-2 border-t border-line pt-6">
              <p className="text-[16px] text-muted">¿Este celular solo va a escanear para la caja de otra persona?</p>
              <Button variant="secondary" size="lg" onClick={() => { setScanMode('vincular'); setScanning(true); }}><Icon name="scan" size={18} /> Usar como escáner de una caja</Button>
            </div>
          </>
        )
      ) : (
      <div className="grid items-start gap-6" style={{ paddingBottom: dockH + 24 }}>
        {/* Carta: es lo único que se toca en cada venta, ocupa la pantalla */}
        <div className="flex flex-col gap-5">
          {review > 0 && <ReviewBanner count={review} />}
          {storageProblem && <p role="alert" className="rounded-[var(--radius-ctl)] bg-bad/15 px-3 py-2.5 text-sm font-semibold text-bad-ink">{storageProblem}</p>}
          {!products.length && <EmptyState title="La carta está vacía">Un dueño la carga en Panel → Carta de la barra.</EmptyState>}
          {categories.map((c) => (
            <section key={c} aria-labelledby={`cat-${c}`}>
              <h2 id={`cat-${c}`} className="bar-cat mb-2 text-[13px] font-semibold tracking-wide text-muted uppercase">{barCategoryLabel(c)}</h2>
              <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,170px),1fr))]">
                {products.filter((p) => p.category === c).map((p) => {
                  const q = cart[p.id] ?? 0;
                  const level = stockLevel(stock[p.id]);
                  const left = stockText(stock[p.id]);
                  return (
                    <button key={p.id} type="button" onClick={() => add(p.id, 1)} aria-label={`${p.name}, ${money(p.price)}${left ? `, ${left.toLowerCase()}` : ''}${q ? `, ${q} en el pedido` : ''}`}
                      className={`bar-tile relative flex min-h-[88px] cursor-pointer flex-col justify-between gap-2 rounded-[var(--radius-ctl)] p-3 text-left active:bg-surface-3 ${q ? 'bg-chrome/15 ring-2 ring-chrome ring-inset' : 'bg-surface hover:bg-surface-2'}`}>
                      <span className="pr-9 text-[17px] leading-tight font-semibold">{p.name}</span>
                      <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="num text-[15px] text-muted">{money(p.price)}</span>
                        {left && level !== 'ok' && <span className={`text-[13px] font-semibold ${level === 'agotado' ? 'text-bad-ink' : 'text-warn-ink'}`}>{left}</span>}
                      </span>
                      {q ? <span className="num absolute top-2.5 right-2.5 grid min-w-8 place-items-center rounded-full bg-chrome px-1.5 py-0.5 text-base font-bold text-on-chrome">{q}</span> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {/* Ticket y cobro: abajo fijo en el celular, columna en la compu */}
        {/* Cobro: widget flotante abajo a la derecha; la carta usa todo el ancho de la pantalla. */}
        <aside ref={dock} aria-label="Pedido y cobro" className="fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] shadow-[var(--shadow-float)] lg:inset-x-auto lg:right-4 lg:bottom-4 lg:w-[380px] lg:rounded-[var(--radius-box)] lg:border lg:px-4 lg:pt-3 lg:pb-4">
          <div>
          <div className="min-w-0">
          {last && (
            <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-ok-soft px-3 py-2 text-sm font-semibold text-ok-ink">
              <span className="min-w-0">{last.text}</span>
              {last.ref && <button type="button" className="min-h-11 shrink-0 cursor-pointer rounded-[var(--radius-ctl)] border border-ok/50 px-4 font-semibold hover:bg-ok/10" onClick={() => setUndoLast(true)}>Deshacer</button>}
            </div>
          )}

          {client && (
            <div className="mb-3 border-b border-line pb-3">
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate"><b>{client.name}</b>{client.walletId && <span className="num text-muted"> · saldo {money(client.balance ?? 0)}</span>}</p>
                <button type="button" className="min-h-10 shrink-0 cursor-pointer px-1 text-sm text-muted underline underline-offset-4" onClick={() => { saleRef.current = newRef(); setClient(null); setPerk(null); }}>Quitar</button>
              </div>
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
              <button type="button" onClick={() => { setScanMode('cliente'); setScanning(true); }} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong px-3 text-sm font-semibold hover:bg-surface-2">
                <Icon name="scan" size={18} /> QR del cliente
              </button>
            ) : <span />}
            {lines.length > 0 && <button type="button" onClick={reset} className="min-h-11 cursor-pointer px-2 text-sm text-muted underline underline-offset-4">Vaciar pedido</button>}
          </div>

          {lines.length > 0 && (
            <ul className="mb-2 max-h-32 overflow-y-auto lg:mb-0 lg:max-h-28">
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

          </div>
          <div>
          <div className="mb-3 flex items-end justify-between gap-3 whitespace-nowrap">
            <div className="flex flex-col items-start">
              <span className="text-sm text-muted">{count ? (fromWallet || discount ? 'A cobrar' : `${count} ${count === 1 ? 'ítem' : 'ítems'}`) : 'Total'}</span>
              {(discount > 0 || fromWallet > 0) && <span className="num text-xs text-muted">{money(total)}{discount ? ` − benef. ${money(discount)}` : ''}{fromWallet ? ` − saldo ${money(fromWallet)}` : ''}</span>}
            </div>
            <b className="bar-total num text-[32px] leading-none font-bold [font-stretch:110%] lg:text-[26px]">{money(toPay)}</b>
          </div>

          {toPay > 0 || !lines.length ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" className="h-16 text-lg lg:h-12 lg:text-base" disabled={!lines.length} loading={busy} onClick={() => charge('efectivo')}>Efectivo</Button>
              <Button variant="primary" className="h-16 text-lg lg:h-12 lg:text-base" disabled={!lines.length} loading={busy} onClick={() => charge('qr_mp')}>Transferencia</Button>
            </div>
          ) : (
            <Button variant="primary" className="h-16 w-full text-lg lg:h-12 lg:text-base" loading={busy} onClick={() => charge('efectivo')}>Listo · lo cubre {discount && !fromWallet ? 'el beneficio' : 'su saldo'}</Button>
          )}
          </div>
          </div>
        </aside>
      </div>

      )}

      <dialog
        ref={scannerDialog}
        aria-label="Escanear QR del cliente"
        onClose={() => setScanning(false)}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink backdrop:bg-black/70 open:flex open:flex-col"
      >
        {scanning && <div className="flex min-h-0 flex-1 flex-col p-4">
          <p className="mb-3 text-center text-lg font-semibold">{scanMode === 'vincular' ? 'Escaneá el código que muestra la caja (menú → Conectar un celular)' : 'Escaneá el QR de la entrada o del beneficio'}</p>
          <div className="min-h-0 flex-1"><Scanner onScan={identify} fill /></div>
          <Button variant="secondary" size="lg" className="mt-3" onClick={() => setScanning(false)}>Cancelar</Button>
        </div>}
      </dialog>
      {shift?.id && <PairDialog open={pairing} onClose={() => setPairing(false)} shiftId={shift.id} station={station} />}
      <CloseShift open={closing} onClose={() => setClosing(false)} shift={shift} onClosed={() => { setLast(null); reset(); void refresh(); }} />
      <MySales open={salesOpen} onClose={() => setSalesOpen(false)} nameOf={(id) => db.products.find((p) => p.id === id)?.name ?? 'Producto'} shift={shift} me={me} onChanged={() => void refresh()} />
      {me?.lead && <LeadBoard open={boardOpen} onClose={() => setBoardOpen(false)} onChanged={() => void refresh()} />}
      <ReasonModal open={undoLast} onClose={() => setUndoLast(false)} title="¿Por qué la deshacés?" submitLabel="Deshacer venta" onSubmit={undo} />
    </StaffShell>
  );
}

function FullscreenItem() {
  const fs = useFullscreen();
  if (fs.full || !fs.can) return null;
  return <button type="button" className={MENU_ITEM} onClick={fs.enter}>Pantalla completa</button>;
}

function ReviewBanner({ count }: { count: number }) {
  const items = bar.reviewItems();
  return (
    <div role="status" className="flex items-start justify-between gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2.5 text-sm font-semibold text-warn-ink">
      <span>
        {count === 1 ? 'Quedó algo sin resolver' : `Quedaron ${count} cosas sin resolver`}: anotalo y avisale a un dueño.
        {items.slice(-2).map((i) => <span key={i.ref} className="mt-1 block font-normal">{i.message}</span>)}
      </span>
      <button type="button" className="min-h-11 shrink-0 cursor-pointer px-2 underline underline-offset-4" onClick={() => bar.clearReview()}>Entendido</button>
    </div>
  );
}
