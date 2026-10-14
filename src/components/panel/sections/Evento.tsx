import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import type { EventInfo } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { useReadiness } from './Estado';
import { RemoteChangeNotice, useDraft, useLastChange } from '../useDraft';
import { dateTime } from '@/lib/domain/money';

export default function Evento() {
  const db = useDB();
  // Se vuelve a montar cuando llegan los datos reales, para no editar un formulario vacío.
  return <EventoForm key={db.event.id} />;
}

function EventoForm() {
  const db = useDB();
  const ready = useReadiness();
  // No se puede salir de borrador hasta completar la puesta en marcha.
  const locked = !ready.canPublish && db.event.status === 'borrador';
  const ev = useDraft({ name: db.event.name, venue: db.event.venue, address: db.event.address, doorsOpen: db.event.doorsOpen, capacity: db.event.capacity, status: db.event.status });
  const st = useDraft({ ...db.settings });
  const last = useLastChange(db.event.id);
  const [busy, setBusy] = useState<'ev' | 'st' | null>(null);
  const e = ev.draft;
  const s = st.draft;
  async function saveEvent() {
    setBusy('ev');
    const ok = report(await api.updateEvent(ev.changes()), 'Evento actualizado');
    setBusy(null);
    if (ok) ev.saved();
  }
  async function saveSettings() {
    setBusy('st');
    const ok = report(await api.updateSettings(st.changes()), 'Ajustes guardados');
    setBusy(null);
    if (ok) st.saved();
  }
  return (
    <>
      <PageHeader title="Datos del evento" />
      {last && <p className="-mt-3 mb-5 text-sm text-muted">Último cambio: {last.who} · {dateTime(last.at)}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardTitle>Evento</CardTitle>
          {ev.remote && <RemoteChangeNotice who={last?.who} onDiscard={ev.discard} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre"><input id="ev-name" className="input" value={e.name} onChange={(x) => ev.set({ name: x.target.value })} /></Field>
            <Field label="Lugar"><input id="ev-venue" className="input" value={e.venue} onChange={(x) => ev.set({ venue: x.target.value })} /></Field>
            <Field label="Dirección" hint="Calle y número, como en Google Maps."><input id="ev-address" className="input" value={e.address} onChange={(x) => ev.set({ address: x.target.value })} /></Field>
            <Field label="Apertura de puertas" hint="Por ejemplo: 00:30"><input id="ev-doors" className="input" value={e.doorsOpen} onChange={(x) => ev.set({ doorsOpen: x.target.value })} /></Field>
            <Field label="Aforo" hint="Capacidad habilitada del lugar"><input id="ev-cap" className="input num" type="number" inputMode="numeric" min={1} value={e.capacity} onChange={(x) => ev.set({ capacity: Number(x.target.value) })} /></Field>
            <Field label="Estado" hint={locked ? 'Para abrir la venta, completá la puesta en marcha.' : undefined}>
              <select id="ev-status" className="input" value={e.status} onChange={(x) => ev.set({ status: x.target.value as EventInfo['status'] })}>
                <option value="borrador">Borrador (no se vende)</option><option value="pausada">Venta cerrada</option><option value="en_venta" disabled={locked}>En venta{locked ? ' (falta completar la puesta en marcha)' : ''}</option><option value="agotado" disabled={locked}>Agotado</option><option value="finalizado" disabled={locked}>Finalizado</option>
              </select>
            </Field>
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
            <Field label="Rotación del QR (segundos)" hint="Fijo en 30 s"><input className="input num" value={s.qrRotationSeconds} disabled /></Field>
            <Field label="Lugares en la sala común" hint="Tope de personas del sector"><input id="st-cap-comun" className="input num" type="number" min={0} value={s.sectorCapacity?.comun ?? ''} onChange={(x) => st.set({ sectorCapacity: { ...s.sectorCapacity, comun: Number(x.target.value) } })} /></Field>
            <Field label="Lugares en el VIP" hint="Mesas + vouchers"><input id="st-cap-vip" className="input num" type="number" min={0} value={s.sectorCapacity?.vip ?? ''} onChange={(x) => st.set({ sectorCapacity: { ...s.sectorCapacity, vip: Number(x.target.value) } })} /></Field>
          </div>
          <h3 className="mt-5 text-[15px] font-semibold">Pago por transferencia</h3>
          <p className="text-[13px] text-muted">Sin alias, la web solo ofrece Mercado Pago. Con alias, el comprador elige y ustedes confirman en Ventas.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Field label="Alias"><input id="st-alias" className="input" value={s.transferAlias ?? ''} onChange={(x) => st.set({ transferAlias: x.target.value.trim() })} placeholder="mala.costumbre.mp" /></Field>
            <Field label="Titular de la cuenta"><input id="st-holder" className="input" value={s.transferHolder ?? ''} onChange={(x) => st.set({ transferHolder: x.target.value })} /></Field>
            <Field label="CBU / CVU (opcional)"><input id="st-cbu" className="input num" inputMode="numeric" value={s.transferCbu ?? ''} onChange={(x) => st.set({ transferCbu: x.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Reserva mientras transfieren (min)" hint="Por defecto 120 (2 horas)"><input id="st-tres" className="input num" type="number" min={15} value={s.transferReservationMinutes ?? 120} onChange={(x) => st.set({ transferReservationMinutes: Number(x.target.value) })} /></Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" disabled={!st.dirty} loading={busy === 'st'} onClick={saveSettings}>Guardar ajustes</Button>
            {st.dirty && <Button variant="ghost" onClick={st.discard}>Descartar cambios</Button>}
          </div>
        </Card>
      </div>
    </>
  );
}
