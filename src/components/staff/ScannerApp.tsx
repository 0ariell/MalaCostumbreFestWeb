import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import '@/styles/tw-app.css';
import '@/styles/staff.css';
import { useSession } from '@/lib/data';
import { door } from '@/lib/door/door';
import { PLACE_TEXT, placeOf, placeOfGate, qrCounts, REASON_TEXT, type DoorVerdict } from '@/lib/door/offline';
import { money, time } from '@/lib/domain/money';
import { Button, LinkButton } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/LoadingState';
import { Scanner } from './Scanner';
import { HoldButton, useFullscreen, useWakeLock } from './appMode';
import { InstallApp, useAppInstall } from './InstallApp';
import { scanFeedback, scanNudge } from './feedback';
import { onChanges } from '@/lib/realtime/changes';

/**
 * Escáner solo (plan 14 · §7): toda la pantalla es la cámara. Resultado gigante 1,5 s y sigue
 * escaneando. Grupo: botones grandes "¿cuántos entran?". Sin señal funciona con la lista bajada.
 * Salir o buscar por DNI: manteniendo apretado (para no tocarlo sin querer).
 */
const getDoor = () => door.get();
const SHOW_MS = 1500;

export default function ScannerApp() {
  const session = useSession();
  const state = useSyncExternalStore(door.subscribe, getDoor, getDoor);
  const [shown, setShown] = useState<DoorVerdict | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [groupCount, setGroupCount] = useState(1);
  const [started, setStarted] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState('');
  const timer = useRef<number | null>(null);
  const groupSelect = useRef<HTMLSelectElement>(null);
  const fs = useFullscreen();
  const installation = useAppInstall();
  useWakeLock(true);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/staff/sw.js', { scope: '/staff/' }).catch(() => undefined);
    const on = () => setOnline(navigator.onLine);
    on(); window.addEventListener('online', on); window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);
  useEffect(() => { door.bindUser(session.user?.id ?? null); }, [session.user]);
  useEffect(() => { if (session.user && !state.savedAt && navigator.onLine) void door.download(); }, [session.user, state.savedAt]);
  // Igual que la puerta: con señal, la lista se renueva sola cada 5 minutos. Sin esto, un bloqueo o una transferencia hechos
  // durante la noche no llegaban nunca a este celular.
  useEffect(() => {
    if (!session.user) return;
    const id = setInterval(() => { if (navigator.onLine) void door.download(); }, 5 * 60_000);
    // En vivo: una compra, una transferencia aprobada o un bloqueo nuevo baja la lista enseguida
    // (como mucho una vez por minuto, para no gastar datos con cada ingreso).
    let last = 0, later: ReturnType<typeof setTimeout> | undefined;
    const fresh = () => {
      if (!navigator.onLine) return;
      const wait = 60_000 - (Date.now() - last);
      if (wait > 0) { later ??= setTimeout(() => { later = undefined; fresh(); }, wait); return; }
      last = Date.now(); void door.download();
    };
    const off = onChanges(['orders', 'blacklist', 'guest_list', 'ticket_types'], fresh);
    return () => { clearInterval(id); clearTimeout(later); off(); };
  }, [session.user]);
  useEffect(() => {
    if (shown?.ok && shown.group?.pending) groupSelect.current?.focus();
  }, [shown]);

  function show(v: DoorVerdict) {
    if (timer.current) clearTimeout(timer.current);
    setShown(v);
    const pending = v.ok && v.group?.pending;
    if (pending) setGroupCount(v.group!.remaining);
    if (pending) scanNudge(); else scanFeedback(v.ok);
    if (!pending) timer.current = window.setTimeout(() => setShown(null), v.ok ? SHOW_MS : SHOW_MS + 1000);
  }
  /** true: ese QR ya se resolvió; el lector no lo relee mientras siga frente a la cámara. */
  async function scan(raw: string) {
    if (busy || shown) return false;
    setBusy(true);
    try { const v = await door.scan(raw); show(v); return v.ok; } finally { setBusy(false); }
  }
  async function enter(passId: string, n: number) { setBusy(true); try { show(await door.enterGroup(passId, n)); } finally { setBusy(false); } }

  if (!session.ready) return <LoadingState fullPage label="Abriendo el escáner…" detail="Comprobando tu acceso a la puerta." />;
  if (!session.user || !session.can('door.scan'))
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-black p-6 text-center text-white">
        <p>{session.user ? 'Tu usuario no tiene acceso a la puerta.' : 'Ingresá con el usuario del equipo.'}</p>
        <LinkButton href={`/login?next=${encodeURIComponent('/staff/escaner')}${session.user ? '&cambiar=1' : ''}`} variant="primary">Ingresar</LinkButton>
      </div>
    );

  const here = placeOfGate(state.gate);
  const p = PLACE_TEXT[here];
  const entries = state.entries.filter((e) => placeOf(e) === here);
  const inside = entries.filter((e) => e.status === 'usada').length;
  const qr = qrCounts(entries);
  const pending = state.queue.length;
  const g = shown?.ok ? shown.group : undefined;
  const listAge = state.savedAt ? Math.round((Date.now() - state.savedAt) / 60000) : null;

  if (!fs.full && !started) {
    return (
      <main className="min-h-dvh bg-bg px-4 py-8 text-ink">
        <div className="mx-auto flex max-w-lg flex-col gap-6">
          <div>
            <p className="text-sm font-semibold text-muted">{state.gate}</p>
            <h1 className="display mt-1 text-4xl">Preparar escáner</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{here !== 'puerta' ? `Vas a controlar ${p.controlling}. ${p.only} Para volver a la puerta, usá el menú de Puerta.` : 'Instalalo y actualizá la lista con internet antes de abrir la puerta.'}</p>
          </div>

          <InstallApp appName="Puerta" state={installation} />

          <section aria-labelledby="scanner-list-title" className="rounded-[var(--radius-box)] border border-line bg-surface p-5">
            <h2 id="scanner-list-title" className="font-semibold">Lista para trabajar sin señal</h2>
            <p role="status" className={`mt-2 text-sm ${listAge === null ? 'text-warn-ink' : 'text-muted'}`}>
              {listAge === null
                ? 'Todavía no hay una lista guardada en este celular.'
                : `${entries.length} ${p.unit} ${p.saved} ${listAge < 1 ? 'recién' : `hace ${listAge} min`}.`}
            </p>
            <Button className="mt-4" loading={busy} onClick={async () => {
              setBusy(true);
              const result = await door.download();
              setBusy(false);
              setDownloadFeedback(result.ok ? `Lista actualizada: ${door.get().entries.filter((e) => placeOf(e) === here).length} ${p.unit}.` : result.error);
            }}>
              {listAge === null ? 'Bajar lista' : 'Actualizar lista'}
            </Button>
            {downloadFeedback && <p role="status" className="mt-3 text-sm text-muted">{downloadFeedback}</p>}
          </section>

          <Button variant="primary" size="lg" onClick={async () => { if (fs.can) await fs.enter(); setStarted(true); }}>
            {fs.can ? 'Abrir en pantalla completa' : 'Abrir escáner'}
          </Button>
          <LinkButton href="/staff/puerta" variant="ghost">Volver a Puerta</LinkButton>
        </div>
      </main>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-black text-white select-none">
      <Scanner onScan={scan} fill paused={!!shown || busy} />

      {/* Tira mínima arriba */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-black/60 px-3 pt-[calc(8px+env(safe-area-inset-top,0px))] pb-2 text-sm">
        <span className="font-semibold">{state.gate}</span>
        <span className="num">{p.stat}: <b>{inside}</b> · QR: <b>{qr.scanned}</b></span>
        <span className={online ? 'text-ok' : 'text-warn'}>● {online ? 'Señal' : 'Sin señal'}{pending ? ` · ${pending}` : ''}</span>
      </div>

      {/* Resultado gigante */}
      {shown && (
        <div
          aria-live={shown.ok && g?.pending ? undefined : 'assertive'}
          role={shown.ok && g?.pending ? 'dialog' : 'status'}
          aria-modal={shown.ok && g?.pending ? true : undefined}
          aria-labelledby={shown.ok && g?.pending ? 'scanner-group-title' : undefined}
          onKeyDown={(e) => { if (e.key === 'Escape' && shown.ok && g?.pending) setShown(null); }}
          className={`absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center ${!shown.ok ? 'bg-bad' : g?.pending ? 'bg-black/90' : 'bg-ok'}`}
        >
          {shown.ok && g?.pending ? (
            <>
              <h2 id="scanner-group-title" className="display text-[clamp(32px,9vw,56px)]">{here === 'retiro' ? `${g.size} × ${shown.typeName ?? ''}` : `GRUPO DE ${g.size}`}</h2>
              <p className="text-2xl font-bold">{shown.name}{shown.vip ? ' · VIP' : ''}</p>
              {!!shown.balanceDue && <p className="rounded-xl bg-warn/25 px-4 py-2 text-xl font-extrabold text-warn-ink">Faltan {money(shown.balanceDue)} para completar la mesa</p>}
              <p className="text-lg opacity-80">{g.used ? `${p.already} ${g.used}. ` : ''}¿Cuántos {here === 'retiro' ? 'entregás' : `${p.one}n`} ahora?</p>
              <div className="mt-2 flex w-full max-w-sm gap-3">
                <label className="sr-only" htmlFor="scanner-group-count">Cantidad que {p.one}</label>
                <select ref={groupSelect} id="scanner-group-count" className="min-h-20 min-w-0 flex-1 rounded-2xl bg-white/15 px-4 text-center text-3xl font-extrabold" value={Math.min(groupCount, g.remaining)} onChange={(e) => setGroupCount(Number(e.target.value))} disabled={busy}>
                  {Array.from({ length: g.remaining }, (_, i) => i + 1).map((n) => <option className="text-black" key={n} value={n}>{n}</option>)}
                </select>
                <button type="button" disabled={busy} onClick={() => enter(g.passId, Math.min(groupCount, g.remaining))}
                  className="min-h-20 flex-[2] cursor-pointer rounded-2xl bg-white px-4 text-xl font-extrabold text-black">
                  {p.many} {Math.min(groupCount, g.remaining)}
                </button>
              </div>
              <button type="button" className="mt-3 min-h-11 text-white/70 underline" onClick={() => setShown(null)}>Cancelar</button>
            </>
          ) : shown.ok ? (
            <>
              <p className="display text-[clamp(44px,15vw,120px)] leading-none">{p.ok}</p>
              {here !== 'puerta' && (shown.typeName || here === 'retiro') && <p className="display text-[clamp(28px,8vw,52px)]">{shown.typeName ?? 'Pedile que muestre qué compró'}</p>}
              {shown.vip && <p className="rounded-full bg-black px-6 py-2 text-3xl font-extrabold">VIP</p>}
              {!!shown.balanceDue && <p className="rounded-xl bg-warn/25 px-4 py-2 text-xl font-extrabold text-warn-ink">Faltan {money(shown.balanceDue)} para completar la mesa</p>}
              <p className="text-3xl font-bold">{shown.name}</p>
              {g?.admitted ? <p className="text-2xl font-bold">{p.many} {g.admitted}{g.remaining ? ` · quedan ${g.remaining}` : ''}</p> : null}
            </>
          ) : (
            <>
              <p className="display text-[clamp(44px,14vw,96px)] leading-none">{p.no}</p>
              {shown.name && <p className="text-2xl font-bold">{shown.name}</p>}
              <p className="text-xl">{(shown.reason === 'usada' && p.used) || REASON_TEXT[shown.reason]}</p>
              {shown.reason === 'usada' && shown.usedAt && <p className="text-lg opacity-80">{p.did} {time(shown.usedAt)}</p>}
            </>
          )}
        </div>
      )}

      {/* Abajo: pantalla completa y salir/buscar (manteniendo apretado) */}
      {!shown && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-black/60 px-3 pt-2 pb-[calc(10px+env(safe-area-inset-bottom,0px))]">
          <HoldButton onHold={() => { void fs.exit(); location.href = '/staff/puerta'; }}>Mantené para buscar por DNI</HoldButton>
          {!fs.full && fs.can && <button type="button" onClick={fs.enter} className="min-h-11 cursor-pointer rounded-[var(--radius-ctl)] bg-white px-4 text-sm font-bold text-black">Pantalla completa</button>}
        </div>
      )}
    </div>
  );
}
