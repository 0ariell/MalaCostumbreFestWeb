import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import type { ScanOutcome } from '@/lib/data/api';
import { insideCount, isBlacklisted } from '@/lib/domain/access';
import { dynamicToken, signToken, windowAt } from '@/lib/domain/qr';
import { money, time } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Field, ListRow } from '@/components/ui/primitives';
import { CapacityGrid } from '@/components/ui/CapacityGrid';
import { toast } from '@/components/ui/toast';
import { Scanner } from './Scanner';
import { StaffShell } from './StaffShell';

type Display =
  | { ok: true; title: string; name: string; dni?: string; detail: string; extra?: string }
  | { ok: false; title: string; name?: string; dni?: string; detail: string };

const GATES = ['Puerta 1', 'Puerta 2', 'Fila VIP'];

export default function DoorApp() {
  const db = useDB();
  const [gate, setGate] = useState(GATES[0]!);
  const [offline, setOffline] = useState(false);
  const [hhmm, setHhmm] = useState('00:40');
  const [shown, setShown] = useState<Display | null>(null);
  const [log, setLog] = useState<{ at: string; ok: boolean; text: string }[]>([]);
  const [q, setQ] = useState('');
  const [manual, setManual] = useState('');

  const inside = insideCount(db);
  const pending = db.checkins.filter((c) => c.offline).length;

  function show(d: Display) {
    setShown(d);
    setLog((l) => [{ at: new Date().toISOString(), ok: d.ok, text: `${d.name ?? d.title} · ${d.detail}` }, ...l].slice(0, 12));
    try { navigator.vibrate?.(d.ok ? 60 : [80, 60, 80]); } catch { /* sin vibración */ }
  }

  function fromOutcome(o: ScanOutcome) {
    const t = o.result.ticket;
    if (o.result.ok)
      show({
        ok: true, title: 'PASA', name: t!.holderName, dni: t!.holderDni,
        detail: [o.typeName, o.batchName, t!.seatRole === 'titular' ? 'Titular de mesa' : t!.seatRole === 'invitado' ? 'Invitado de mesa' : ''].filter(Boolean).join(' · '),
        extra: [o.result.note, o.promoterName ? `Pública: ${o.promoterName}` : 'Compra directa', o.walletBalance !== undefined ? `Saldo barra ${money(o.walletBalance)}` : ''].filter(Boolean).join(' · '),
      });
    else show({ ok: false, title: 'NO PASA', name: t?.holderName, dni: t?.holderDni, detail: o.result.message });
  }

  async function scan(raw: string) {
    fromOutcome(await api.scan(raw, { gate, offline }));
  }

  // Simulaciones para probar sin un segundo celular
  async function simulate(kind: 'valida' | 'captura' | 'usada' | 'bloqueada' | 'falsa') {
    const valid = db.tickets.filter((t) => t.status === 'valida' && !isBlacklisted(db, t.holderDni));
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    if (kind === 'falsa') return scan('MC1.tk-00000.123.abcdefabcdef');
    if (kind === 'bloqueada') {
      const t = db.tickets.find((x) => isBlacklisted(db, x.holderDni));
      return t ? scan(await dynamicToken(t.id, t.qrSecret)) : toast('No hay entradas bloqueadas', 'bad');
    }
    if (kind === 'usada') {
      const t = pick(db.tickets.filter((x) => x.status === 'usada'));
      return t ? scan(await dynamicToken(t.id, t.qrSecret)) : toast('Todavía no entró nadie: escaneá una válida primero.', 'bad');
    }
    const t = pick(valid);
    if (!t) return toast('No quedan entradas válidas', 'bad');
    if (kind === 'captura') return scan(await signToken(t.id, t.qrSecret, windowAt(Date.now()) - 4));
    return scan(await dynamicToken(t.id, t.qrSecret));
  }

  const term = q.trim().toLowerCase();
  const results = term.length >= 2
    ? [
        ...db.tickets.filter((t) => t.holderName.toLowerCase().includes(term) || t.holderDni.includes(term)).slice(0, 6).map((t) => ({ kind: 't' as const, t })),
        ...db.guests.filter((g) => g.name.toLowerCase().includes(term) || g.dni.includes(term)).slice(0, 4).map((g) => ({ kind: 'g' as const, g })),
      ]
    : [];

  return (
    <StaffShell
      title={gate}
      perm="door.scan"
      right={
        <button
          className={`cursor-pointer rounded-[var(--radius-ctl)] border px-3 py-1.5 text-xs font-semibold ${offline ? 'border-warn/50 text-[#fcd38a]' : 'border-ok/40 text-[#86efac]'}`}
          onClick={async () => {
            if (offline) { const n = await api.syncOffline(); toast(n ? `Señal recuperada: ${n} ingresos sincronizados` : 'Conectado'); }
            else toast('Modo sin señal: se sigue escaneando con la lista descargada.');
            setOffline(!offline);
          }}
        >
          ● {offline ? `Sin señal · ${pending} por sincronizar` : 'Conectado'}
        </button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-4">
          <div
            aria-live="assertive"
            className={`flex min-h-[200px] flex-col justify-center gap-1.5 sm:min-h-[260px] rounded-[var(--radius-box)] border-2 p-6 text-center ${
              !shown ? 'border-line-strong bg-surface' : shown.ok ? 'border-ok bg-ok-soft' : 'border-bad bg-bad-soft'
            }`}
          >
            {!shown ? (
              <>
                <div className="display text-4xl text-faint">LISTO</div>
                <p className="text-muted">Escaneá el QR de la entrada o buscá por DNI.</p>
              </>
            ) : (
              <>
                <div className={`display text-[clamp(30px,7vw,48px)] ${shown.ok ? 'text-[#4ade80]' : 'text-[#f87171]'}`}>{shown.title}</div>
                {shown.name && <div className="text-2xl font-bold">{shown.name}</div>}
                {shown.dni && shown.dni !== '—' && <div className="num text-lg">DNI {shown.dni}</div>}
                <div className="text-muted">{shown.detail}</div>
                {shown.ok && shown.extra && <div className="text-sm">{shown.extra}</div>}
                {shown.ok && <div className="mt-1 text-xs text-faint">Controlá que el DNI físico coincida.</div>}
              </>
            )}
          </div>
          <Scanner onScan={scan} label="Escanear con la cámara" />
          <Card>
            <CardTitle>Buscar por DNI o nombre</CardTitle>
            <input id="door-q" className="input" placeholder="Ej. 43.218 o Martina" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="mt-2">
              {results.map((r) =>
                r.kind === 't' ? (
                  <ListRow key={r.t.id}>
                    <span className="min-w-0 truncate">{r.t.holderName} <span className="text-xs text-faint">· {r.t.holderDni} · {db.ticketTypes.find((x) => x.id === r.t.ticketTypeId)?.name}</span></span>
                    {r.t.status === 'valida' ? <Button size="sm" onClick={async () => fromOutcome(await api.admitTicket(r.t.id, { gate, offline }))}>Dar ingreso</Button> : <Badge>{r.t.status === 'usada' ? 'Ya entró' : 'Anulada'}</Badge>}
                  </ListRow>
                ) : (
                  <ListRow key={r.g.id}>
                    <span className="min-w-0 truncate">{r.g.name} <span className="text-xs text-faint">· {r.g.dni} · lista {db.profiles.find((p) => p.id === r.g.promoterId)?.name.split(' ')[0]}</span></span>
                    {r.g.checkedInAt ? <Badge>Ya entró</Badge> : (
                      <Button size="sm" onClick={async () => {
                        const res = await api.admitGuest(r.g.id, { gate, offline, hhmm });
                        if (res.ok) show({ ok: true, title: 'PASA', name: res.value.name, dni: r.g.dni, detail: res.value.detail });
                        else show({ ok: false, title: 'NO PASA', name: r.g.name, dni: r.g.dni, detail: res.error });
                      }}>Ingreso de lista</Button>
                    )}
                  </ListRow>
                ),
              )}
              {term.length >= 2 && !results.length && <p className="py-3 text-sm text-muted">No está en el sistema.</p>}
            </div>
          </Card>
          <details className="card group p-4 sm:p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between text-[15px] font-semibold text-muted hover:text-ink">Probar sin otro celular<span className="text-xs font-normal">Prototipo</span></summary>
            <div className="mt-3">
            <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))]">
              <Button onClick={() => simulate('valida')}>Entrada válida</Button>
              <Button onClick={() => simulate('usada')}>Ya usada</Button>
              <Button onClick={() => simulate('captura')}>Captura vieja</Button>
              <Button onClick={() => simulate('bloqueada')}>DNI bloqueado</Button>
              <Button onClick={() => simulate('falsa')}>QR falso</Button>
            </div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) scan(manual.trim()); setManual(''); }}>
              <input aria-label="Código manual" id="door-manual" className="input num" placeholder="Pegar código MC1…" value={manual} onChange={(e) => setManual(e.target.value)} />
              <Button type="submit">Validar</Button>
            </form>
          </div>
          </details>
        </div>
        <div className="flex flex-col gap-4">
          <Card>
            <CardTitle right={<span className={`num ${inside > db.event.capacity * 0.95 ? 'text-[#fca5a5]' : ''}`}>{inside} adentro de {db.event.capacity}</span>}>Aforo</CardTitle>
            <CapacityGrid
              total={db.event.capacity}
              columns={40}
              caption={`${inside} personas adentro`}
              segments={[
                { label: 'Con entrada', count: db.tickets.filter((t) => t.status === 'usada').length, color: '#d6ccff' },
                { label: 'De listas', count: db.guests.filter((g) => g.checkedInAt).length, color: '#a78bfa' },
              ]}
            />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Field label="Puerta"><select id="door-gate" className="input" value={gate} onChange={(e) => setGate(e.target.value)}>{GATES.map((g) => <option key={g}>{g}</option>)}</select></Field>
              <Field label="Hora (simulada)" hint="Para probar los free con horario"><select id="door-hour" className="input" value={hhmm} onChange={(e) => setHhmm(e.target.value)}>{['23:50', '00:40', '01:20', '01:45', '02:30'].map((h) => <option key={h}>{h}</option>)}</select></Field>
            </div>
          </Card>
          <Card>
            <CardTitle>Últimos escaneos</CardTitle>
            {log.length ? log.map((l, i) => (
              <ListRow key={i}><span className="min-w-0 truncate text-sm"><span className={l.ok ? 'text-ok' : 'text-bad'}>●</span> {l.text}</span><span className="num text-xs text-faint">{time(l.at)}</span></ListRow>
            )) : <p className="text-sm text-muted">Todavía no escaneaste.</p>}
          </Card>
        </div>
      </div>
    </StaffShell>
  );
}

