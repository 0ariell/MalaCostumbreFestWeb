import { useConfirm } from '@/components/ui/useConfirm';
import { useState } from 'react';
import { api } from '@/lib/data';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field, Switch, ToggleRow } from '@/components/ui/primitives';
import { featuresOf } from '@/lib/domain/eventFeatures';
import { report } from '@/components/ui/toast';
import { PageHeader, RefsGate, useBaseDB } from './shared';
import { RemoteChangeNotice, useDraft, useLastChange } from '../useDraft';
import { dateTime } from '@/lib/domain/money';
import { isSiteGateActive } from '@/lib/domain/siteGate';
import { argentinaToIso, dayOf, events, hourOf } from '@/lib/data/supabase/events';
import { useRef } from 'react';
import { STATUS } from '@/lib/domain/status';

const STATUS_LABEL = { borrador: STATUS.borrador.label, pausada: STATUS.cerrada.label, en_venta: STATUS.en_venta.label, agotado: STATUS.agotada.label, finalizado: STATUS.terminada.label } as const;

/** Con cambios sin guardar, los botones quedan pegados abajo (arriba de la barra del celular), como en Entradas. */
const STICKY_SAVE = 'sticky bottom-[calc(92px+env(safe-area-inset-bottom,0px))] z-20 mt-4 flex flex-wrap items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-4 py-3 shadow-[0_8px_24px_rgb(0_0_0/.25)] lg:bottom-4';

function EventoBody() {
  const db = useBaseDB();
  // Se vuelve a montar cuando llegan los datos reales, para no editar un formulario vacío.
  return <EventoForm key={db.event.id} />;
}

function EventoForm() {
  const db = useBaseDB();
  const { confirm, dialog } = useConfirm();
  const ev = useDraft({ name: db.event.name, day: dayOf(db.event.date), hour: hourOf(db.event.date), end: db.event.endsAt ? `${dayOf(db.event.endsAt, true)}T${hourOf(db.event.endsAt)}` : '', venue: db.event.venue, address: db.event.address, doorsOpen: db.event.doorsOpen, capacity: db.event.capacity, minAge: db.event.minAge });
  const st = useDraft({ ...db.settings, capComun: db.settings.sectorCapacity?.comun, capVip: db.settings.sectorCapacity?.vip });
  const last = useLastChange(db.event.id);
  const [busy, setBusy] = useState<'ev' | 'st' | null>(null);
  const e = ev.draft;
  const s = st.draft;
  const gateActive = isSiteGateActive(s);
  async function saveEvent() {
    // Valores vacíos o en cero rompen la web y la venta: se frenan antes de guardar.
    if (!String(e.name).trim()) return report({ ok: false, error: 'El evento necesita un nombre.' }, '');
    if (!(Number(e.capacity) >= 1)) return report({ ok: false, error: 'El aforo tiene que ser de al menos 1 persona.' }, '');
    if (!(Number.isInteger(Number(e.minAge)) && Number(e.minAge) >= 0 && Number(e.minAge) <= 99)) return report({ ok: false, error: 'La edad mínima va como un número, por ejemplo 18.' }, '');
    if (e.doorsOpen && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(e.doorsOpen).trim())) return report({ ok: false, error: 'La apertura de puertas va como 00:30.' }, '');
    const { day, hour, end, ...patch } = ev.changes();
    if (day !== undefined || hour !== undefined) {
      if (!e.day || !/^\d{2}:\d{2}$/.test(String(e.hour))) return report({ ok: false, error: 'Elegí el día y la hora.' }, '');
      const date = argentinaToIso(String(e.day), String(e.hour));
      if (!(await confirm({ title: '¿Cambiar el día o la hora?', text: 'Las entradas ya vendidas siguen valiendo para esta fecha. Avisale a quienes compraron: el mail de la entrada no se reenvía solo.', ok: 'Cambiar' }))) return;
      Object.assign(patch, { date });
    }
    const endTime = e.end ? new Date(`${e.end}:00-03:00`) : null;
    if (endTime && !Number.isFinite(endTime.getTime())) return report({ ok: false, error: 'Elegí un día y una hora de cierre válidos.' }, '');
    const endsAt = endTime?.toISOString() ?? null;
    if (endsAt && Date.parse(endsAt) <= Date.parse(argentinaToIso(e.day, e.hour))) {
      return report({ ok: false, error: 'El cierre tiene que ser posterior al inicio.' }, '');
    }
    if (end !== undefined) Object.assign(patch, { endsAt });
    setBusy('ev');
    const ok = report(await api.updateEvent(patch), 'Evento actualizado');
    setBusy(null);
    if (ok) ev.saved();
  }
  async function saveSettings() {
    if (st.changes().siteGateEnabled === true && !(await confirm({ title: '¿Cerrar la web al público?', text: 'Con la pantalla de espera activa nadie puede ver las entradas ni comprar hasta la fecha que elegiste. El equipo sigue entrando al panel.', ok: 'Activar pantalla de espera', danger: true }))) return;
    setBusy('st');
    const { capComun, capVip, ...patch } = st.changes();
    if (capComun !== undefined || capVip !== undefined) {
      patch.sectorCapacity = { comun: capComun, vip: capVip };
    }
    const ok = report(await api.updateSettings(patch), 'Ajustes guardados');
    setBusy(null);
    if (ok) st.saved();
  }
  return (
    <>
      <PageHeader title="Datos del evento" />
      {last && <p className="-mt-3 mb-5 text-sm text-muted">Último cambio: {last.who} · {dateTime(last.at)}</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardTitle>Evento</CardTitle>
          {ev.remote && <RemoteChangeNotice who={last?.who} onDiscard={ev.discard} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre"><input id="ev-name" className="input" value={e.name} onChange={(x) => ev.set({ name: x.target.value })} /></Field>
            <Field label="Día"><input id="ev-day" className="input num" type="date" value={e.day} onChange={(x) => ev.set({ day: x.target.value })} /></Field>
            <Field label="Hora de inicio" hint="Hora argentina. Antes de las 8 cuenta como madrugada de esa noche."><input id="ev-hour" className="input num" type="time" value={e.hour} onChange={(x) => ev.set({ hour: x.target.value })} /></Field>
            <Field label="Fin de la noche" hint="Hora argentina. Al llegar, la portada pasa a la próxima fecha y se cierran las nuevas compras online. Si lo dejás vacío, se usan 18 horas desde el inicio."><input className="input num" type="datetime-local" value={e.end} onChange={(x) => ev.set({ end: x.target.value })} /></Field>
            <Field label="Lugar"><input id="ev-venue" className="input" value={e.venue} onChange={(x) => ev.set({ venue: x.target.value })} /></Field>
            <Field label="Dirección" hint="Calle y número, como en Google Maps."><input id="ev-address" className="input" value={e.address} onChange={(x) => ev.set({ address: x.target.value })} /></Field>
            <Field label="Apertura de puertas" hint="Por ejemplo: 00:30"><input id="ev-doors" className="input" value={e.doorsOpen} onChange={(x) => ev.set({ doorsOpen: x.target.value })} /></Field>
            <Field label="Aforo" hint="Capacidad habilitada del lugar"><input id="ev-cap" className="input num" type="number" inputMode="numeric" min={1} value={e.capacity} onChange={(x) => ev.set({ capacity: Number(x.target.value) })} /></Field>
            <Field label="Edad mínima" hint="Se muestra en la web. 0 si no hay edad mínima."><input id="ev-min-age" className="input num" type="number" inputMode="numeric" min={0} max={99} value={e.minAge} onChange={(x) => ev.set({ minAge: Number(x.target.value) })} /></Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2.5 text-sm">
            <span><span className="text-muted">Estado de la venta: </span><b>{STATUS_LABEL[db.event.status]}</b></span>
            <a className="inline-flex min-h-11 items-center font-medium text-chrome underline underline-offset-4" href="/panel">Gestionar desde Inicio</a>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" disabled={!ev.dirty} loading={busy === 'ev'} onClick={saveEvent}>Guardar evento</Button>
            {ev.dirty && <Button variant="ghost" onClick={ev.discard}>Descartar cambios</Button>}
          </div>
        </Card>
        <Card>
          <CardTitle>Ajustes de venta</CardTitle>
          {st.remote && <RemoteChangeNotice who={last?.who} onDiscard={st.discard} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Comisión de Mercado Pago (%)" hint="Solo para estimar el neto"><input id="st-mp" className="input num" type="number" step={0.1} value={s.mpFeePct} onChange={(x) => st.set({ mpFeePct: Number(x.target.value) })} /></Field>
            <Field label="Reserva durante el pago (min)"><input id="st-res" className="input num" type="number" min={5} value={s.reservationMinutes} onChange={(x) => st.set({ reservationMinutes: Number(x.target.value) })} /></Field>
            <Field label="Límite para transferir (horas antes)"><input id="st-tr" className="input num" type="number" min={0} value={s.transferDeadlineHours} onChange={(x) => st.set({ transferDeadlineHours: Number(x.target.value) })} /></Field>
            <Field label="Completar señas hasta" hint="Hora límite para pagar el saldo de mesas y vouchers."><input id="st-deposit-due" className="input num" type="time" required value={s.depositDueTime ?? '04:00'} onChange={(x) => st.set({ depositDueTime: x.target.value })} /></Field>
            <Field label="Lugares en la sala común" hint="Tope de personas del sector"><input id="st-cap-comun" className="input num" type="number" min={0} value={s.capComun ?? ''} onChange={(x) => st.set({ capComun: Number(x.target.value) })} /></Field>
            <Field label="Lugares en el VIP" hint="Mesas + vouchers"><input id="st-cap-vip" className="input num" type="number" min={0} value={s.capVip ?? ''} onChange={(x) => st.set({ capVip: Number(x.target.value) })} /></Field>
          </div>
          <h3 className="mt-5 text-[15px] font-semibold">Pago por transferencia</h3>
          <p className="text-[13px] text-muted">Sin alias, la web solo ofrece Mercado Pago. Con alias, el comprador elige y ustedes confirman en Ventas.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Field label="Alias"><input id="st-alias" className="input" value={s.transferAlias ?? ''} onChange={(x) => st.set({ transferAlias: x.target.value.trim() })} placeholder="mala.costumbre.mp" /></Field>
            <Field label="Titular de la cuenta"><input id="st-holder" className="input" value={s.transferHolder ?? ''} onChange={(x) => st.set({ transferHolder: x.target.value })} /></Field>
            <Field label="CBU / CVU (opcional)" clear={() => st.set({ transferCbu: '' })}><input id="st-cbu" className="input num" inputMode="numeric" value={s.transferCbu ?? ''} onChange={(x) => st.set({ transferCbu: x.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Reserva mientras transfieren (min)" hint="Por defecto 120 (2 horas)"><input id="st-tres" className="input num" type="number" min={15} value={s.transferReservationMinutes ?? 120} onChange={(x) => st.set({ transferReservationMinutes: Number(x.target.value) })} /></Field>
          </div>
        </Card>
      </div>
      <FeaturesCard />
      <CoverCard />
      <VenuePlanCard key={db.event.id} />
      <Card className="mt-4">
        <CardTitle>Pantalla de espera</CardTitle>
        <p className="mb-4 max-w-[64ch] text-sm text-muted">Cerrá la web pública temporalmente mientras preparan la fiesta. El equipo sigue entrando al panel y la pantalla se abre sola cuando termina la cuenta.</p>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-ctl)] bg-surface-2 px-4 py-3">
          <div>
            <p className="font-semibold">Mostrar pantalla de espera</p>
            <p className="text-sm text-muted">Solo afecta la portada pública.</p>
          </div>
          <Switch checked={!!s.siteGateEnabled} label="Mostrar pantalla de espera" onChange={(checked) => st.set({ siteGateEnabled: checked })} />
        </div>
        <div className="mt-4 max-w-sm">
          <Field label="Disponible nuevamente el" hint="La hora se guarda según tu zona horaria.">
            <input id="st-gate-until" className="input" type="datetime-local" value={localDateTime(s.siteGateUntil)} min={localDateTime(new Date().toISOString())} onChange={(x) => st.set({ siteGateUntil: x.target.value ? new Date(x.target.value).toISOString() : null })} />
          </Field>
        </div>
        <p className={`mt-3 text-sm ${gateActive ? 'text-ok-ink' : 'text-muted'}`}>{gateActive ? 'La pantalla está activa y la web pública se encuentra cerrada.' : 'La pantalla está apagada o la fecha ya pasó.'}</p>
      </Card>
      {/* Ajustes de venta y Pantalla de espera son un mismo borrador: un solo Guardar, pegado abajo mientras haya cambios. */}
      {st.dirty && (
        <div role="region" aria-label="Ajustes sin guardar" className={STICKY_SAVE}>
          <p className="w-full text-sm font-medium sm:mr-auto sm:w-auto">Tenés ajustes sin guardar</p>
          <Button variant="ghost" onClick={st.discard}>Descartar</Button>
          <Button variant="primary" loading={busy === 'st'} onClick={saveSettings} className="flex-1 sm:flex-none">Guardar ajustes</Button>
        </div>
      )}
      {dialog}
    </>
  );
}

/** Qué manejamos en esta fecha: barra y puerta. Lo apagado desaparece del panel y de las apps de esa fecha. */
function FeaturesCard() {
  const settings = useBaseDB().settings;
  const f = featuresOf(settings);
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<'bar' | 'door' | null>(null);
  async function toggle(which: 'bar' | 'door', on: boolean) {
    const what = which === 'bar' ? 'la barra' : 'la puerta';
    if (!on && !(await confirm({ title: `¿${what === 'la barra' ? 'Apagar la barra' : 'Apagar la puerta'} en esta fecha?`, text: `Todo lo de ${what} desaparece del panel y la app de ${what} deja de funcionar en esta fecha. Lo que ya se cargó no se borra: si la volvés a prender, vuelve igual.`, ok: 'Apagar', danger: true }))) return;
    setBusy(which);
    report(await api.updateSettings(which === 'bar' ? { barEnabled: on } : { doorEnabled: on }), on ? `${what[0].toUpperCase()}${what.slice(1)} prendida.` : `${what[0].toUpperCase()}${what.slice(1)} apagada.`);
    setBusy(null);
  }
  return (
    <Card className="mt-4">
      <CardTitle>Qué manejamos en esta fecha</CardTitle>
      <p className="mb-3 max-w-[64ch] text-sm text-muted">En algunos lugares la barra o la puerta las maneja el boliche. Lo que apagues desaparece del panel y de las apps de esta fecha.</p>
      <div className="flex flex-col gap-2">
        <ToggleRow label="Barra" detail={f.bar ? 'Cobramos la barra con el sistema: carta, cajas y saldo de las entradas.' : 'La maneja el lugar: no aparece nada de barra.'} checked={f.bar} disabled={busy !== null} onChange={(v) => void toggle('bar', v)} />
        <ToggleRow label="Puerta" detail={f.door ? 'Escaneamos los QR en la entrada.' : 'La maneja el lugar: no aparece nada de puerta.'} checked={f.door} disabled={busy !== null} onChange={(v) => void toggle('door', v)} />
      </div>
      {dialog}
    </Card>
  );
}

/** Portada de la fecha: la imagen de su tarjeta en "¿Qué fecha?". */
function CoverCard() {
  const cover = useBaseDB().settings.cover;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError('');
    const up = await events.uploadCover(file);
    if (!up.ok) { setBusy(false); setError(up.error); return; }
    report(await api.updateSettings({ cover: up.value }), 'Portada actualizada');
    setBusy(false);
  }
  return (
    <Card className="mt-4">
      <CardTitle>Portada</CardTitle>
      <div className="flex flex-wrap items-center gap-4">
        <div className="aspect-[16/10] w-full max-w-[280px] overflow-hidden rounded-[18px] border border-line-strong bg-surface-2">
          <img src={cover || '/brand/mala-costumbre-ttf-board-800.webp'} alt={cover ? 'Portada de la fecha' : 'Portada por defecto'} className="size-full object-cover" />
        </div>
        <div className="flex max-w-[40ch] flex-col items-start gap-2">
          <p className="text-sm text-muted">La imagen de la tarjeta de esta fecha cuando el equipo elige con qué fecha trabajar. JPG, PNG o WEBP, hasta 5 MB.</p>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(x) => { void pick(x.target.files?.[0]); x.target.value = ''; }} />
          <Button variant="secondary" loading={busy} onClick={() => fileRef.current?.click()}>{cover ? 'Cambiar portada' : 'Subir portada'}</Button>
          {error && <p role="alert" className="text-[13px] text-bad-ink">{error}</p>}
        </div>
      </div>
    </Card>
  );
}

function localDateTime(iso?: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function VenuePlanCard() {
  const plan = useBaseDB().settings.venuePlan;
  const types = useBaseDB().ticketTypes.filter((t) => t.kind === 'mesa' && !t.archivedAt);
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState('');
  const draft = useDraft(plan?.layout === 'image' ? { image: plan.image, tables: plan.tables ?? [], remove: false } : { image: '', tables: [], remove: false });
  const input = useRef<HTMLInputElement>(null);
  const { image, tables } = draft.draft;

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    const result = await events.uploadCover(file);
    if (result.ok) draft.set({ image: result.value, tables: [], remove: false });
    else report(result, '');
    setBusy(false);
  }

  async function save() {
    setBusy(true);
    if (report(await api.updateSettings({ venuePlan: image ? { layout: 'image', image, tables } : null }), 'Plano guardado')) draft.saved();
    setBusy(false);
  }

  return <Card className="mt-4">
    <CardTitle>Plano del lugar</CardTitle>
    <p className="mb-3 text-sm text-muted">Subí una imagen. Para permitir reservas desde el plano, elegí una mesa y tocá su ubicación.</p>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" loading={busy} onClick={() => input.current?.click()}>{image ? 'Cambiar imagen' : 'Subir plano'}</Button>
      {(image || plan) && <Button variant="ghost" disabled={busy} onClick={() => draft.set({ image: '', tables: [], remove: true })}>Quitar plano</Button>}
      <Button variant="primary" disabled={busy || !draft.dirty} onClick={save}>Guardar plano</Button>
    </div>
    {image && <div className="mt-4 space-y-4">
      <Field label="Mesa para ubicar"><select className="input" value={selected} onChange={(e) => select(e.target.value)}>
        <option value="">Elegir mesa</option>
        {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select></Field>
      <button type="button" className="relative block max-w-md cursor-crosshair" aria-label="Ubicar la mesa en el plano" disabled={!selected}
        onClick={(e) => {
          if (e.detail === 0) return;
          const box = e.currentTarget.getBoundingClientRect();
          const x = Math.round((e.clientX - box.left) * 100 / box.width);
          const y = Math.round((e.clientY - box.top) * 100 / box.height);
          draft.set({ tables: [...tables.filter((t) => t.ticketTypeId !== selected), { ticketTypeId: selected, x, y }] });
        }}>
        <img src={image} className="block max-w-full" alt="Plano de la fecha" />
        {tables.map((t) => <span key={t.ticketTypeId} style={{ left: `${t.x}%`, top: `${t.y}%` }} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-chrome px-2 py-1 text-xs font-bold text-black">{types.find((x) => x.id === t.ticketTypeId)?.name}</span>)}
      </button>
      {selected && <Field label="Posición manual (porcentaje desde el borde izquierdo y superior)">
        <div className="flex gap-2">
          {(['x', 'y'] as const).map((axis) => <input key={axis} className="input" type="number" aria-label={axis === 'x' ? 'Horizontal' : 'Vertical'} min={0} max={100} value={tables.find((t) => t.ticketTypeId === selected)?.[axis] ?? ''} onChange={(e) => {
            const existing = tables.find((t) => t.ticketTypeId === selected) ?? { ticketTypeId: selected, x: 50, y: 50 };
            const value = Math.max(0, Math.min(100, Number(e.target.value)));
            draft.set({ tables: [...tables.filter((t) => t.ticketTypeId !== selected), { ...existing, [axis]: value }] });
          }} />)}
        </div>
      </Field>}
      {tables.some((t) => t.ticketTypeId === selected) && <Button variant="ghost" onClick={() => draft.set({ tables: tables.filter((t) => t.ticketTypeId !== selected) })}>Quitar posición de la mesa</Button>}
    </div>}
  </Card>;
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function Evento() {
  return <RefsGate><EventoBody /></RefsGate>;
}
