import { useEffect, useRef, useState } from 'react';
import { useDB } from '@/lib/data';
import { bar, type BarClient } from '@/lib/door/bar';
import { parsePair, peersLabel, type LiveSale } from '@/lib/door/barLive';
import { money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { StatusPill, Switch } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/toast';
import { Scanner } from '../Scanner';
import { StaffShell } from '../StaffShell';
import { useWakeLock } from '../appMode';
import { scanFeedback } from '../feedback';
import { useBarLive } from './useBarLive';

/**
 * Celular como escáner de una caja: escanea el QR del cliente y la caja lo ve al instante.
 * Muestra el pedido que se está armando en la caja y avisa cuando se cobró. No cobra: cobra la caja.
 */
const FIXED_KEY = 'mc-bar-escaner-fijo';

export function RemoteScanner({ shiftId, onExit }: { shiftId: string; onExit: () => void }) {
  const db = useDB();
  const [sale, setSale] = useState<LiveSale | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doneText, setDoneText] = useState<string | null>(null);
  // Escáner fijo: la cámara queda abierta y lee un cliente tras otro, sin tocar nada (se recuerda en este celular).
  const [fixed, setFixed] = useState(() => { try { return localStorage.getItem(FIXED_KEY) === '1'; } catch { return false; } });
  const [last, setLast] = useState<string | null>(null);
  function toggleFixed(on: boolean) {
    setFixed(on);
    try { localStorage.setItem(FIXED_KEY, on ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }
  const dialog = useRef<HTMLDialogElement>(null);
  useWakeLock(true);
  const live = useBarLive({
    shiftId, role: 'escaner', name: 'Celular',
    current: () => sale,
    onSale: (s) => setSale((cur) => (!cur || s.at >= cur.at ? s : cur)),
    onDone: (text) => { setDoneText(text); try { navigator.vibrate?.(80); } catch { /* */ } },
  });
  const station = live.peers.find((p) => p.role === 'caja')?.name || 'la caja';
  useEffect(() => { if (!doneText) return; const id = setTimeout(() => setDoneText(null), 8000); return () => clearTimeout(id); }, [doneText]);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (scanning && !d.open) d.showModal();
    if (!scanning && d.open) d.close();
  }, [scanning]);

  async function scanned(raw: string) {
    setScanning(false);
    if (parsePair(raw)) return toast('Ese es el código de una caja. Escaneá el QR del cliente.', 'bad');
    setBusy(true);
    const r = await bar.lookup(raw);
    setBusy(false);
    scanFeedback(r.ok);
    if (!r.ok) return toast(r.error, 'bad');
    send(r.value);
  }
  function send(client: BarClient | null) {
    const next: LiveSale = { cart: sale?.cart ?? {}, client, perkId: null, ref: sale?.ref ?? crypto.randomUUID(), at: Date.now(), from: live.me };
    setSale(next);
    live.publish(next);
    if (client && fixed) setLast(`${client.name}: enviado a ${station}.`);
    else if (client) toast(`${client.name}: enviado a ${station}.`);
  }

  const connected = live.status === 'conectado' && live.peers.some((p) => p.role === 'caja');
  const items = Object.entries(sale?.cart ?? {}).map(([id, q]) => ({ p: db.products.find((x) => x.id === id), q })).filter((l) => l.p);
  const total = items.reduce((a, l) => a + l.p!.price * l.q, 0);
  const client = sale?.client ?? null;

  return (
    <StaffShell title="Escáner" perm="bar.charge" status={
      live.status === 'sin_permiso' ? <StatusPill tone="bad">Esa caja ya no está abierta</StatusPill>
        : connected ? <StatusPill tone="ok">{peersLabel(live.peers, 'escaner')}</StatusPill>
          : <StatusPill tone="warn">{live.status === 'sin_conexion' ? 'Sin señal: reconectando' : 'Buscando la caja…'}</StatusPill>
    }>
      <div className="mx-auto flex max-w-md flex-col gap-5 pt-2">
        <div>
          <h2 className="title-page">Escáner de {station}</h2>
          <p className="mt-1 text-[16px] text-muted">Escaneá el QR del cliente: aparece en la caja al instante. La caja cobra.</p>
        </div>

        {doneText && <p role="status" className="rounded-[var(--radius-ctl)] bg-ok-soft px-4 py-3 text-[16px] font-semibold text-ok-ink">Cobrado · {doneText}</p>}

        {fixed ? (
          <section aria-label="Escáner fijo" className="flex flex-col gap-2">
            <div className="relative h-[min(56vh,440px)] overflow-hidden rounded-[var(--radius-box)] bg-black">
              <Scanner onScan={scanned} fill paused={busy || live.status === 'sin_permiso'} />
            </div>
            <p role="status" className="min-h-6 text-center text-[15px] font-semibold">{busy ? 'Buscando…' : last ?? 'Apuntá al QR del cliente: se lee solo.'}</p>
          </section>
        ) : (
          <Button variant="primary" className="h-24 text-xl" loading={busy} disabled={live.status === 'sin_permiso'} onClick={() => setScanning(true)}>
            <Icon name="scan" size={26} /> Escanear QR del cliente
          </Button>
        )}
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-box)] border border-line bg-surface px-4 py-3">
          <span className="min-w-0"><b className="block text-[16px]">Escáner fijo</b><span className="text-sm text-muted">La cámara queda abierta y lee un cliente tras otro. Ideal con el celular parado en la barra y la caja en la compu.</span></span>
          <Switch checked={fixed} onChange={toggleFixed} label="Escáner fijo" on="Sí" off="No" />
        </div>

        <section aria-labelledby="remote-sale" className="rounded-[var(--radius-box)] border border-line bg-surface p-4">
          <h3 id="remote-sale" className="text-sm font-semibold text-muted">Pedido en la caja</h3>
          {client ? (
            <div className="mt-2 flex items-center justify-between gap-3 border-b border-line pb-3">
              <p className="min-w-0"><b className="text-[18px]">{client.name}</b>{client.walletId && <span className="num block text-muted">Saldo {money(client.balance ?? 0)}</span>}{client.perks.length > 0 && <span className="block text-sm text-chrome">{client.perks.length === 1 ? '1 beneficio' : `${client.perks.length} beneficios`} para usar</span>}</p>
              <button type="button" className="min-h-11 shrink-0 cursor-pointer px-2 text-sm text-muted underline underline-offset-4" onClick={() => send(null)}>Quitar</button>
            </div>
          ) : <p className="mt-2 text-[15px] text-muted">Sin cliente escaneado.</p>}
          {items.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1">
              {items.map((l) => <li key={l.p!.id} className="flex justify-between gap-3 text-[16px]"><span><span className="num font-semibold">{l.q}×</span> {l.p!.name}</span><span className="num text-muted">{money(l.p!.price * l.q)}</span></li>)}
              <li className="mt-2 flex justify-between border-t border-line pt-2 text-[18px] font-bold"><span>Total</span><span className="num">{money(total)}</span></li>
            </ul>
          ) : <p className="mt-3 text-[15px] text-muted">La caja todavía no cargó productos.</p>}
        </section>

        <Button variant="secondary" size="lg" onClick={onExit}>Dejar de ser escáner</Button>
      </div>

      <dialog ref={dialog} aria-label="Escanear QR del cliente" onClose={() => setScanning(false)} className="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink backdrop:bg-black/70 open:flex open:flex-col">
        {scanning && <div className="flex min-h-0 flex-1 flex-col p-4">
          <p className="mb-3 text-center text-lg font-semibold">Escaneá el QR de la entrada o del beneficio</p>
          <div className="min-h-0 flex-1"><Scanner onScan={scanned} fill /></div>
          <Button variant="secondary" size="lg" className="mt-3" onClick={() => setScanning(false)}>Cancelar</Button>
        </div>}
      </dialog>
    </StaffShell>
  );
}
