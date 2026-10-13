import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import type { EventInfo, Settings } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { useReadiness } from './Estado';

export default function Evento() {
  const db = useDB();
  // Se vuelve a montar cuando llegan los datos reales, para no editar un formulario vacío.
  return <EventoForm key={`${db.event.id}:${db.event.status}`} />;
}

function EventoForm() {
  const db = useDB();
  const ready = useReadiness();
  // No se puede salir de borrador hasta completar la puesta en marcha.
  const locked = !ready.canPublish && db.event.status === 'borrador';
  const [e, setE] = useState(db.event);
  const [s, setS] = useState(db.settings);
  const set = (p: Partial<EventInfo>) => setE({ ...e, ...p });
  const setSet = (p: Partial<Settings>) => setS({ ...s, ...p });
  return (
    <>
      <PageHeader title="Datos del evento" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardTitle>Evento</CardTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre"><input id="ev-name" className="input" value={e.name} onChange={(x) => set({ name: x.target.value })} /></Field>
            <Field label="Lugar"><input id="ev-venue" className="input" value={e.venue} onChange={(x) => set({ venue: x.target.value })} /></Field>
            <Field label="Dirección"><input id="ev-address" className="input" value={e.address} onChange={(x) => set({ address: x.target.value })} /></Field>
            <Field label="Apertura de puertas"><input id="ev-doors" className="input" value={e.doorsOpen} onChange={(x) => set({ doorsOpen: x.target.value })} /></Field>
            <Field label="Aforo" hint="Capacidad habilitada del lugar"><input id="ev-cap" className="input num" type="number" min={1} value={e.capacity} onChange={(x) => set({ capacity: Number(x.target.value) })} /></Field>
            <Field label="Estado">
              <select id="ev-status" className="input" value={e.status} onChange={(x) => set({ status: x.target.value as EventInfo['status'] })}>
                <option value="borrador">Borrador (no se vende)</option><option value="en_venta" disabled={locked}>En venta{locked ? ' (falta completar la puesta en marcha)' : ''}</option><option value="agotado" disabled={locked}>Agotado</option><option value="finalizado" disabled={locked}>Finalizado</option>
              </select>
            </Field>
          </div>
          <Button className="mt-4" variant="primary" onClick={async () => report(await api.updateEvent({ name: e.name, venue: e.venue, address: e.address, doorsOpen: e.doorsOpen, capacity: e.capacity, status: e.status }), 'Evento actualizado')}>Guardar evento</Button>
        </Card>
        <Card>
          <CardTitle>Ajustes de venta</CardTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Comisión de Mercado Pago (%)" hint="Solo para estimar el neto"><input id="st-mp" className="input num" type="number" step={0.1} value={s.mpFeePct} onChange={(x) => setSet({ mpFeePct: Number(x.target.value) })} /></Field>
            <Field label="Reserva durante el pago (min)"><input id="st-res" className="input num" type="number" min={5} value={s.reservationMinutes} onChange={(x) => setSet({ reservationMinutes: Number(x.target.value) })} /></Field>
            <Field label="Límite para transferir (horas antes)"><input id="st-tr" className="input num" type="number" min={0} value={s.transferDeadlineHours} onChange={(x) => setSet({ transferDeadlineHours: Number(x.target.value) })} /></Field>
            <Field label="Rotación del QR (segundos)" hint="Fijo en 30 s en el prototipo"><input className="input num" value={s.qrRotationSeconds} disabled /></Field>
          </div>
          <Button className="mt-4" variant="primary" onClick={async () => report(await api.updateSettings(s), 'Ajustes guardados')}>Guardar ajustes</Button>
        </Card>
      </div>
    </>
  );
}
