import { useEffect, useState, useSyncExternalStore } from 'react';
import { door } from '@/lib/door/door';
import { REASON_TEXT, type DoorVerdict } from '@/lib/door/offline';
import { dateTime, time } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, ListRow } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { printList, printableHtml } from '@/lib/door/printList';
import { Scanner } from './Scanner';
import { StaffShell } from './StaffShell';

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
  const state = useSyncExternalStore(door.subscribe, getDoor, getDoor);
  const online = useOnline();
  const [shown, setShown] = useState<DoorVerdict | null>(null);
  const [log, setLog] = useState<{ at: string; v: DoorVerdict }[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [gateDraft, setGateDraft] = useState(state.gate);

  // Primera vez en este celular: baja la lista sola.
  useEffect(() => { if (!state.savedAt && navigator.onLine) void door.download(); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  function show(v: DoorVerdict) {
    setShown(v);
    // Un grupo a la espera de "¿cuántos entran?" todavía no es un ingreso: no va al historial.
    if (v.ok && v.group?.pending) { try { navigator.vibrate?.(40); } catch { /* */ } return; }
    setLog((l) => [{ at: new Date().toISOString(), v }, ...l].slice(0, 15));
    try { navigator.vibrate?.(v.ok ? 80 : [120, 80, 120]); } catch { /* sin vibración */ }
  }
  async function scan(raw: string) { if (busy) return; setBusy(true); try { show(await door.scan(raw)); } finally { setBusy(false); } }
  async function admit(id: string) {
    // Titular de un grupo: primero se elige cuántos entran.
    const g = door.groupOf(id);
    const e = state.entries.find((x) => x.ticketId === id);
    if (g.size > 1 && e) {
      if (g.remaining === 0) { show({ ok: false, reason: 'usada', name: e.holderName, dni: e.holderDni, usedAt: e.usedAt, offline: true }); setQ(''); return; }
      show({ ok: true, ticketId: id, name: e.holderName, dni: e.holderDni, typeName: e.typeName, vip: e.vip, fijo: false, offline: !navigator.onLine, manual: true, group: { ...g, pending: true } });
      setQ('');
      return;
    }
    setBusy(true); try { show(await door.admit(id)); setQ(''); } finally { setBusy(false); }
  }
  async function enter(passId: string, n: number) { setBusy(true); try { show(await door.enterGroup(passId, n)); } finally { setBusy(false); } }
  async function admitGuest(id: string) { setBusy(true); try { show(await door.admitGuest(id)); setQ(''); } finally { setBusy(false); } }

  const total = state.entries.filter((e) => e.status !== 'anulada').length;
  const inside = state.entries.filter((e) => e.status === 'usada').length;
  const results = door.search(q);
  const guestResults = door.searchGuests(q);
  const guestsIn = state.guests.filter((g) => g.checkedInAt).length;
  const listAge = state.savedAt ? Math.round((Date.now() - state.savedAt) / 60000) : null;

  return (
    <StaffShell
      title={state.gate}
      perm="door.scan"
      right={
        <span role="status" className={`rounded-[var(--radius-ctl)] border px-3 py-1.5 text-xs font-semibold ${online ? 'border-ok/40 text-ok-ink' : 'border-warn/50 text-warn-ink'}`}>
          ● {online ? 'Con señal' : 'Sin señal'}{state.queue.length + state.guestQueue.length ? ` · ${state.queue.length + state.guestQueue.length} por subir` : ''}
        </span>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-4">
          <div
            aria-live="assertive"
            className={`flex min-h-[220px] flex-col justify-center gap-1.5 rounded-[var(--radius-box)] border-2 p-6 text-center sm:min-h-[260px] ${!shown ? 'border-line-strong bg-surface' : shown.ok ? 'border-ok bg-ok-soft' : 'border-bad bg-bad-soft'}`}
          >
            {!shown ? (
              <>
                <div className="display text-4xl text-faint">LISTO</div>
                <p className="text-muted">Escaneá el QR de la entrada o buscá por DNI.</p>
              </>
            ) : shown.ok && shown.group?.pending ? (
              <>
                <div className="display text-[clamp(28px,6vw,44px)] text-ink">GRUPO DE {shown.group.size}</div>
                <div className="text-2xl font-bold">{shown.name}</div>
                <div className="num text-lg">DNI {shown.dni}{shown.vip ? ' · VIP' : ''}</div>
                <p className="text-muted">{shown.group.used ? `Ya entraron ${shown.group.used}. ` : ''}Quedan {shown.group.remaining}. ¿Cuántos entran ahora?</p>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {Array.from({ length: Math.min(shown.group.remaining, 10) }, (_, i) => shown.group!.remaining - i).map((n) => (
                    <Button key={n} variant={n === shown.group!.remaining ? 'primary' : 'secondary'} size="lg" loading={busy && n === shown.group!.remaining} disabled={busy} onClick={() => enter(shown.group!.passId, n)}>
                      {n === shown.group!.remaining ? `Entran ${n}` : n}
                    </Button>
                  ))}
                </div>
              </>
            ) : shown.ok ? (
              <>
                <div className="display text-[clamp(34px,8vw,56px)] text-ok-ink">PASA</div>
                {shown.vip && <div className="rounded-full bg-violet px-4 py-1 text-lg font-extrabold text-white">VIP</div>}
                {shown.group?.admitted ? <div className="text-xl font-bold">Entran {shown.group.admitted}{shown.group.remaining ? ` · quedan ${shown.group.remaining}` : ' · grupo completo'}</div> : null}
                <div className="text-2xl font-bold">{shown.name}</div>
                <div className="num text-lg">DNI {shown.dni}</div>
                {shown.typeName && <div className="text-muted">{shown.typeName}</div>}
                {(shown.fijo || shown.manual) && <div className="mt-1 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-1.5 text-sm font-semibold text-warn-ink">Pedí el DNI y controlá que coincida</div>}
                {shown.offline && <div className="text-xs text-faint">Registrado sin señal · se sube solo</div>}
              </>
            ) : (
              <>
                <div className="display text-[clamp(30px,7vw,48px)] text-bad-ink">NO PASA</div>
                {shown.name && <div className="text-2xl font-bold">{shown.name}</div>}
                {shown.dni && <div className="num text-lg">DNI {shown.dni}</div>}
                <div className="text-lg">{REASON_TEXT[shown.reason]}</div>
                {shown.reason === 'usada' && shown.usedAt && <div className="text-sm text-muted">Ingresó {time(shown.usedAt)}</div>}
              </>
            )}
          </div>
          <Scanner onScan={scan} label="Escanear con la cámara" />
          <Card>
            <CardTitle>Buscar por DNI o nombre (entradas y listas)</CardTitle>
            <input id="door-q" className="input" inputMode="search" placeholder="Ej. 43218 o Martina" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="mt-2">
              {results.map((e) => (
                <ListRow key={e.ticketId}>
                  <span className="min-w-0 truncate">{e.holderName} <span className="text-xs text-faint">· {e.holderDni} · {e.typeName}</span></span>
                  {e.status === 'valida' || door.groupOf(e.ticketId).remaining > 0 ? !e.blocked
                    ? <Button size="sm" loading={busy} onClick={() => admit(e.ticketId)}>{door.groupOf(e.ticketId).size > 1 ? `Grupo · quedan ${door.groupOf(e.ticketId).remaining}` : 'Dar ingreso'}</Button>
                    : <Badge tone="bad">Bloqueada</Badge>
                    : <Badge tone="bad">{e.blocked ? 'Bloqueada' : e.status === 'usada' ? `Entró ${e.usedAt ? time(e.usedAt) : ''}` : 'Anulada'}</Badge>}
                </ListRow>
              ))}
              {guestResults.map((g) => (
                <ListRow key={g.guestId}>
                  <span className="min-w-0 truncate">{g.name} <span className="text-xs text-faint">· {g.dni} · lista{g.promoterName ? ` de ${g.promoterName.split(' ')[0]}` : ''}{g.validUntil ? ` · hasta ${g.validUntil}` : ''}</span></span>
                  {g.checkedInAt ? <Badge>Entró {time(g.checkedInAt)}</Badge> : <Button size="sm" loading={busy} onClick={() => admitGuest(g.guestId)}>Ingreso de lista</Button>}
                </ListRow>
              ))}
              {q.trim().length >= 2 && !results.length && !guestResults.length && <p className="py-3 text-sm text-muted">No está en la lista de este celular. {listAge === null ? 'Bajá la lista primero.' : 'Si compró recién, actualizá la lista.'}</p>}
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardTitle>Esta puerta</CardTitle>
            <p className="num text-3xl font-bold">{inside} <span className="text-base font-normal text-muted">de {total} entradas ingresaron</span></p>
            {state.guests.length > 0 && <p className="num text-sm text-muted">Listas: {guestsIn} de {state.guests.length}</p>}
            <p className="mt-1 text-sm text-muted">
              {listAge === null ? 'Todavía no bajaste la lista.' : `Lista: ${state.entries.length} entradas, bajada ${listAge < 1 ? 'recién' : `hace ${listAge} min`}.`}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" loading={busy} onClick={async () => { setBusy(true); const r = await door.download(); setBusy(false); toast(r.ok ? `Lista actualizada: ${r.count} entradas` : r.error, r.ok ? 'ok' : 'bad'); }}>Actualizar lista</Button>
              {state.entries.length > 0 && <Button size="sm" variant="ghost" onClick={() => printList(printableHtml({ title: `Mala Costumbre · ${state.gate}`, savedAt: state.savedAt, entries: state.entries, guests: state.guests }))}>Imprimir lista</Button>}
              {state.queue.length > 0 && <Button size="sm" variant="ghost" onClick={async () => { const n = await door.sync(); toast(n ? `${n} ingresos subidos` : 'Sin señal todavía: se suben solos cuando vuelva', n ? 'ok' : 'bad'); }}>Subir {state.queue.length} ingresos</Button>}
            </div>
            <p className="mt-3 text-xs text-faint">Bajá la lista antes de abrir y cada tanto. Con la lista, la puerta sigue funcionando sin señal. Plan B: imprimila (o guardala como PDF) por si fallan los celulares.</p>
          </Card>

          {state.conflicts.length > 0 && (
            <Card className="border-warn/50">
              <CardTitle>Duplicados para revisar</CardTitle>
              <p className="mb-2 text-sm text-muted">Entraron sin señal por esta puerta pero ya habían ingresado por otra.</p>
              {state.conflicts.slice(0, 8).map((c, i) => <ListRow key={i}><span className="min-w-0 truncate">{c.name}</span><span className="text-xs text-muted">{c.usedAt ? `antes: ${dateTime(c.usedAt)}` : c.reason}</span></ListRow>)}
              <Button className="mt-2" size="sm" variant="ghost" onClick={() => door.clearConflicts()}>Listo, revisado</Button>
            </Card>
          )}

          <Card>
            <CardTitle>Últimos escaneos</CardTitle>
            {log.length ? log.map((l, i) => (
              <ListRow key={i}>
                <span className="min-w-0 truncate">{l.v.ok ? '✓' : '✕'} {l.v.name ?? REASON_TEXT[(l.v as { reason: keyof typeof REASON_TEXT }).reason]}</span>
                <span className="num text-xs text-faint">{time(l.at)}</span>
              </ListRow>
            )) : <p className="text-sm text-muted">Todavía nada.</p>}
          </Card>

          <details className="card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-muted">Nombre de esta puerta</summary>
            <div className="mt-3 flex gap-2">
              <input className="input" value={gateDraft} onChange={(e) => setGateDraft(e.target.value)} aria-label="Nombre de la puerta" />
              <Button size="sm" onClick={() => { door.setGate(gateDraft); toast('Guardado'); }}>Guardar</Button>
            </div>
          </details>
        </div>
      </div>
    </StaffShell>
  );
}
