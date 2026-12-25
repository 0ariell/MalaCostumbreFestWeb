import { DeviceSync } from './DeviceSync';
import { useEffect, useState, useSyncExternalStore } from 'react';
import '@/styles/tw-app.css';
import '@/styles/staff.css';
import { door } from '@/lib/door/door';
import { EXTRA_PLACES, PLACE_TEXT, placeOf, placeOfGate, qrCounts, REASON_TEXT, type DoorVerdict, type Place } from '@/lib/door/offline';
import { dateTime, money, time } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, ListBox, ListRow, SectionLabel, Stat, StatGrid, StatusPill } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { printList, printableHtml } from '@/lib/door/printList';
import { Scanner } from './Scanner';
import { MENU_ITEM, StaffShell } from './StaffShell';
import { useSession } from '@/lib/data';
import { usePrompt } from '@/components/ui/useConfirm';
import { useWakeLock } from './appMode';
import { scanFeedback, scanNudge } from './feedback';
import { onChanges } from '@/lib/realtime/changes';

/**
 * Control de ingreso (plan 13 · C.2 / C.3).
 * Pantalla pensada para la fila: resultado gigante (verde PASA / rojo NO PASA), vibración distinta,
 * escaneo continuo, búsqueda por DNI si el QR no se lee. Funciona sin señal con la lista bajada.
 */
const getDoor = () => door.get();

function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export default function DoorApp() {
  const session = useSession();
  const state = useSyncExternalStore(door.subscribe, getDoor, getDoor);
  const syncProblem = useSyncExternalStore(door.subscribe, door.problem, () => '');
  const online = useOnline();
  const [shown, setShown] = useState<DoorVerdict | null>(null);
  const [log, setLog] = useState<{ at: string; v: DoorVerdict }[]>([]);
  const { prompt: askName, dialog: nameDialog } = usePrompt();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [groupCount, setGroupCount] = useState(1);

  // El verde se borra solo: si queda en pantalla, el que muestra el mismo QR enseguida parece aprobado.
  useEffect(() => {
    if (!shown?.ok || shown.group?.pending) return;
    const id = setTimeout(() => setShown(null), 6000);
    return () => clearTimeout(id);
  }, [shown]);

  useWakeLock(true); // en la fila la pantalla no se apaga sola
  useEffect(() => { door.bindUser(session.user?.id ?? null); }, [session.user]);
  // Primera vez en este celular: baja la lista sola.
  useEffect(() => { if (session.user && !state.savedAt && navigator.onLine) void door.download(); }, [session.user, state.savedAt]);
  // Con señal, la lista se renueva sola cada 5 minutos: así no queda vieja si hay compras, transferencias o bloqueos nuevos.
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

  function show(v: DoorVerdict) {
    setShown(v);
    // Un grupo a la espera de "¿cuántos entran?" todavía no es un ingreso: no va al historial.
    if (v.ok && v.group?.pending) { setGroupCount(v.group.remaining); scanNudge(); return; }
    setLog((l) => [{ at: new Date().toISOString(), v }, ...l].slice(0, 15));
    scanFeedback(v.ok);
  }
  /** true: ese QR ya se resolvió; el lector no lo relee mientras siga frente a la cámara. */
  async function scan(raw: string) {
    if (busy) return false;
    // Se está eligiendo cuántos entran de este mismo grupo: releer su QR no cambia la cantidad elegida.
    if (shown?.ok && shown.group?.pending && shown.group.passId === raw.split('.')[1]) return true;
    setBusy(true);
    try { const v = await door.scan(raw); show(v); return v.ok; } finally { setBusy(false); }
  }
  async function admit(id: string) {
    // Titular de un grupo: primero se elige cuántos entran.
    const g = door.groupOf(id);
    const e = state.entries.find((x) => x.ticketId === id);
    if (g.size > 1 && e) {
      if (g.remaining === 0) { show({ ok: false, reason: 'usada', name: e.holderName, dni: e.holderDni, usedAt: e.usedAt, offline: true }); setQ(''); return; }
      show({ ok: true, ticketId: id, name: e.holderName, dni: e.holderDni, typeName: e.typeName, vip: e.vip, balanceDue: e.balanceDue, fijo: false, offline: !navigator.onLine, manual: true, group: { ...g, pending: true } });
      setQ('');
      return;
    }
    setBusy(true); try { show(await door.admit(id)); setQ(''); } finally { setBusy(false); }
  }
  async function enter(passId: string, n: number) { setBusy(true); try { show(await door.enterGroup(passId, n)); } finally { setBusy(false); } }

  const here = placeOfGate(state.gate);
  const p = PLACE_TEXT[here];
  const places = EXTRA_PLACES.filter((x) => x !== here && state.entries.some((e) => placeOf(e) === x));
  const entries = state.entries.filter((e) => placeOf(e) === here);
  const total = entries.filter((e) => e.status !== 'anulada').length;
  const inside = entries.filter((e) => e.status === 'usada').length;
  const qr = qrCounts(entries);
  function switchPlace(to: Place) {
    const saved = door.setGate(to === 'puerta' ? state.lastGate ?? PLACE_TEXT.puerta.gate : PLACE_TEXT[to].gate);
    if (saved) { setShown(null); setQ(''); setLog([]); }
    toast(saved ? `Listo: controlás ${PLACE_TEXT[to].controlling}` : 'No se pudo guardar en este celular.', saved ? 'ok' : 'bad');
  }
  const results = door.search(q);
  const listAge = state.savedAt ? Math.round((Date.now() - state.savedAt) / 60000) : null;

  return (
    <StaffShell
      title={state.gate}
      perm="door.scan"
      status={<StatusPill tone={online ? 'ok' : 'warn'}>{online ? 'Con señal' : 'Sin señal'}{state.queue.length ? ` · ${state.queue.length} por subir` : ''}</StatusPill>}
      menu={<>
        <DeviceSync area="puerta" station={state.gate} device={state.device} pending={state.queue.length} online={online} operator={session.user?.id} listAt={state.savedAt || undefined} />
        <a href="/staff/escaner" className={MENU_ITEM}>Modo solo escáner</a>
        {[...(here !== 'puerta' ? ['puerta' as const] : []), ...places].map((x) => <button key={x} type="button" className={MENU_ITEM} onClick={() => switchPlace(x)}>{PLACE_TEXT[x].control}</button>)}
        <button type="button" className={MENU_ITEM} onClick={async () => { const g = await askName('Nombre de la puerta', 'Cómo se llama esta puerta', state.gate); if (g) { const saved = door.setGate(g); toast(saved ? 'Guardado' : 'No se pudo guardar en este celular.', saved ? 'ok' : 'bad'); } }}>Cambiar nombre de la puerta</button>
      </>}
    >
      {here !== 'puerta' && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-box)] border border-line-strong bg-surface p-4">
          <p className="min-w-0 flex-1 basis-56"><b>Estás controlando {p.controlling}.</b> <span className="text-muted">{p.only}</span></p>
          <Button size="sm" onClick={() => switchPlace('puerta')}>Volver a la puerta</Button>
        </div>
      )}
      <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-4">
          <div
            aria-live="assertive"
            className={`door-result flex min-h-[260px] flex-col justify-center gap-1.5 rounded-[20px] border-2 p-6 text-center sm:min-h-[280px] ${!shown ? 'border-line-strong bg-surface' : shown.ok ? 'border-ok bg-ok-soft' : 'border-bad bg-bad-soft'}`}
          >
            {!shown ? (
              <>
                <div className="display text-4xl text-muted">LISTO</div>
                <p className="text-muted">Escaneá {p.scan} o buscá por DNI.</p>
              </>
            ) : shown.ok && shown.group?.pending ? (
              <>
                <div className="display text-[clamp(28px,6vw,44px)] text-ink">{here === 'retiro' ? `${shown.group.size} × ${shown.typeName ?? ''}` : `GRUPO DE ${shown.group.size}`}</div>
                <div className="text-2xl font-bold">{shown.name}</div>
                <div className="num text-lg">DNI {shown.dni}{shown.vip ? ' · VIP' : ''}</div>
                {!!shown.balanceDue && <div className="rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2 text-base font-extrabold text-warn-ink">Faltan {money(shown.balanceDue)} para completar la mesa</div>}
                <p className="text-muted">{shown.group.used ? `${p.already} ${shown.group.used}. ` : ''}Quedan {shown.group.remaining}. ¿Cuántos {here === 'retiro' ? 'entregás' : `${p.one}n`} ahora?</p>
                <div className="mx-auto mt-2 flex w-full max-w-sm items-center justify-center gap-2">
                  <label className="sr-only" htmlFor="door-group-count">Cantidad que {p.one}</label>
                  <select id="door-group-count" className="input min-h-12 flex-1" value={Math.min(groupCount, shown.group.remaining)} onChange={(e) => setGroupCount(Number(e.target.value))} disabled={busy}>
                    {Array.from({ length: shown.group.remaining }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <Button variant="primary" size="lg" loading={busy} disabled={busy} onClick={() => enter(shown.group!.passId, Math.min(groupCount, shown.group!.remaining))}>
                    {p.many} {Math.min(groupCount, shown.group.remaining)}
                  </Button>
                </div>
              </>
            ) : shown.ok ? (
              <>
                <div className="display text-[clamp(34px,8vw,56px)] text-ok-ink">{p.ok}</div>
                {shown.vip && <div className="rounded-full bg-violet px-4 py-1 text-lg font-extrabold text-white">VIP</div>}
                {shown.group?.admitted ? <div className="text-xl font-bold">{p.many} {shown.group.admitted}{shown.group.remaining ? ` · quedan ${shown.group.remaining}` : ' · grupo completo'}</div> : null}
                {!!shown.balanceDue && <div className="rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2 text-base font-extrabold text-warn-ink">Faltan {money(shown.balanceDue)} para completar la mesa</div>}
                {here === 'retiro' && <div className="display text-[clamp(24px,6vw,36px)] text-ink">{shown.typeName ?? 'Pedile que muestre qué compró'}</div>}
                <div className="text-2xl font-bold">{shown.name}</div>
                <div className="num text-lg">DNI {shown.dni}</div>
                {here !== 'retiro' && shown.typeName && <div className="text-muted">{shown.typeName}</div>}
                {shown.offline && <div className="text-xs text-faint">Registrado sin señal · se sube solo</div>}
              </>
            ) : (
              <>
                <div className="display text-[clamp(30px,7vw,48px)] text-bad-ink">{p.no}</div>
                {shown.name && <div className="text-2xl font-bold">{shown.name}</div>}
                {shown.dni && <div className="num text-lg">DNI {shown.dni}</div>}
                <div className="text-lg">{(shown.reason === 'usada' && p.used) || REASON_TEXT[shown.reason]}</div>
                {shown.reason === 'usada' && shown.usedAt && <div className="text-sm text-muted">{p.did} {time(shown.usedAt)}</div>}
              </>
            )}
          </div>
          <Scanner onScan={scan} label="Escanear con la cámara" />
          <section aria-labelledby="door-q-label" className="mt-2">
            <SectionLabel id="door-q-label">Buscar por DNI o nombre</SectionLabel>
            <input id="door-q" aria-labelledby="door-q-label" className="input" inputMode="search" placeholder="Ej. 43218 o Martina…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="mt-2">
              {results.map((e) => (
                <ListRow key={e.ticketId}>
                  <span className="min-w-0"><span className="block truncate text-[16px] font-semibold">{e.holderName}</span><span className="num block truncate text-sm text-muted">DNI {e.holderDni} · {e.typeName}</span></span>
                  {e.status === 'valida' || door.groupOf(e.ticketId).remaining > 0 ? !e.blocked
                    ? <Button variant="primary" loading={busy} onClick={() => admit(e.ticketId)}>{door.groupOf(e.ticketId).size > 1 ? `Grupo · quedan ${door.groupOf(e.ticketId).remaining}` : p.admit}</Button>
                    : <Badge tone="bad">Bloqueada</Badge>
                    : <Badge tone="bad">{e.blocked ? 'Bloqueada' : e.status === 'usada' ? `${here === 'puerta' ? 'Entró' : p.did} ${e.usedAt ? time(e.usedAt) : ''}` : 'Anulada'}</Badge>}
                </ListRow>
              ))}
              {q.trim().length >= 2 && !results.length && <p className="py-3 text-sm text-muted">No está en la lista de este celular. {listAge === null ? 'Bajá la lista primero.' : 'Si compró recién, actualizá la lista.'}</p>}
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="door-stats">
            {syncProblem && <p role="alert" className="mb-3 rounded-[var(--radius-ctl)] bg-bad/15 px-3 py-2.5 text-sm font-semibold text-bad-ink">{syncProblem}</p>}
            <SectionLabel id="door-stats">{here === 'puerta' ? 'Ingresos' : p.title} (según la lista de este celular)</SectionLabel>
            <StatGrid>
              <Stat label={p.stat} value={<>{inside}<span className="text-base font-semibold text-muted"> / {total}</span></>} sub={here === 'puerta' || here === 'bus' ? 'personas' : 'del total vendido'} />
              <Stat label="QR escaneados" value={<>{qr.scanned}<span className="text-base font-semibold text-muted"> / {qr.total}</span></>} sub={here === 'puerta' ? 'un grupo o mesa es un QR' : 'varios juntos son un QR'} />
            </StatGrid>
            <p className={`mt-3 text-sm ${listAge === null || listAge > 30 ? 'font-semibold text-bad-ink' : 'text-muted'}`}>
              {listAge === null ? 'Todavía no bajaste la lista: sin ella, la puerta no funciona sin señal.' : `Lista con ${entries.length} ${p.unit}, bajada ${listAge < 1 ? 'recién' : `hace ${listAge} min`}.${listAge > 30 ? ' Está vieja: actualizala apenas tengas señal.' : ''}`}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" loading={busy} onClick={async () => { setBusy(true); const r = await door.download(); setBusy(false); toast(r.ok ? `Lista actualizada: ${door.get().entries.filter((e) => placeOf(e) === here).length} ${p.unit}` : r.error, r.ok ? 'ok' : 'bad'); }}>Actualizar lista</Button>
              {entries.length > 0 && <Button size="sm" variant="ghost" onClick={() => printList(printableHtml({ title: `Mala Costumbre · ${state.gate}`, savedAt: state.savedAt, entries, place: here }))}>Imprimir lista</Button>}
              {state.queue.length > 0 && <Button size="sm" variant="ghost" onClick={async () => { const n = await door.sync(); toast(n ? `${n} ingresos subidos` : (door.problem() || 'Sin señal todavía: se suben solos cuando vuelva'), n ? 'ok' : 'bad'); }}>Subir {state.queue.length} ingresos</Button>}
            </div>
            <p className="mt-2 text-[13px] text-muted">Bajala antes de abrir y cada tanto. Plan B: imprimila por si fallan los celulares.</p>
          </section>

          {state.conflicts.length > 0 && (
            <Card className="border-warn/50">
              <CardTitle>Duplicados para revisar</CardTitle>
              <p className="mb-2 text-sm text-muted">Estas personas entraron sin señal por esta puerta, pero el sistema no los pudo aceptar: o ya estaban adentro, o la entrada se anuló o no era válida a esa hora. Ya están adentro: revisá cada caso.</p>
              {state.conflicts.slice(0, 8).map((c, i) => <ListRow key={i}><span className="min-w-0 truncate">{c.name}</span><span className="text-xs text-muted">{c.usedAt ? `ingresó antes: ${dateTime(c.usedAt)}` : (REASON_TEXT[c.reason as keyof typeof REASON_TEXT] ?? c.reason)}</span></ListRow>)}
              <Button className="mt-2" size="sm" variant="ghost" onClick={() => door.clearConflicts()}>Listo, revisado</Button>
            </Card>
          )}

          <section aria-labelledby="door-log">
            <SectionLabel id="door-log">Últimos escaneos</SectionLabel>
            <ListBox>
              {log.length ? log.map((l, i) => (
                <ListRow key={i}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${l.v.ok ? 'bg-ok' : 'bg-bad'}`} />
                    <span className="min-w-0 truncate"><span className="sr-only">{l.v.ok ? 'Pasó: ' : 'No pasó: '}</span>{l.v.name ?? REASON_TEXT[(l.v as { reason: keyof typeof REASON_TEXT }).reason]}</span>
                  </span>
                  <span className="num text-xs text-muted">{time(l.at)}</span>
                </ListRow>
              )) : <p className="py-4 text-sm text-muted">Todavía nada.</p>}
            </ListBox>
          </section>
        </div>
      </div>
      {nameDialog}
    </StaffShell>
  );
}
