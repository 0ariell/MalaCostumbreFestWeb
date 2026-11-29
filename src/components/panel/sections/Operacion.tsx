import { listEventDevices, type EventDevice } from '@/lib/data/supabase/eventDevices';
import { useCallback, useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { useSession } from '@/lib/data';
import { ownerOperations, type EventReminder, type IncidentSeverity, type OwnerIncident, type OwnerOperationsSnapshot } from '@/lib/data/supabase/ownerOperations';
import { dateTime } from '@/lib/domain/money';
import { Button, LinkButton } from '@/components/ui/Button';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { Badge, Card, CardTitle, EmptyState, Field, ListBox, ListRow, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { report, toast } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { BulkBar, runBulk, SelectAll, SelectBox, useSelection } from '../Bulk';
import { useLiveRefresh } from '@/lib/realtime/changes';

const severityLabel: Record<IncidentSeverity, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };
const severityTone: Record<IncidentSeverity, 'bad' | 'warn' | 'neutral'> = { alta: 'bad', media: 'warn', baja: 'neutral' };

export default function Operacion() {
  const { user } = useSession();
  const [data, setData] = useState<OwnerOperationsSnapshot | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const result = await ownerOperations.load();
    if (result.ok) { setData(result.value); setError(''); } else setError(result.error);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['event_incidents', 'event_reminders', 'orders', 'events'], () => { void load(); }, 60_000);

  const [devices, setDevices] = useState<EventDevice[] | null>(null);
  useEffect(() => {
    let live = true;
    const refresh = () => { void listEventDevices().then((rows) => { if (live) setDevices(rows); }, () => { if (live) setDevices(null); }); };
    refresh();
    const interval = window.setInterval(refresh, 30_000);
    return () => { live = false; window.clearInterval(interval); };
  }, []);
  const activeIncidents = useMemo(() => data?.incidents.filter((item) => !item.resolvedAt) ?? [], [data]);
  const pendingReminders = useMemo(() => data?.reminders.filter((item) => !item.completedAt && !item.cancelledAt) ?? [], [data]);
  const remSel = useSelection(pendingReminders.map((r) => r.id));
  const [remBusy, setRemBusy] = useState(false);
  async function completeMany() {
    setRemBusy(true);
    const picked = pendingReminders.filter((r) => remSel.has(r.id));
    const n = await runBulk(picked, (r) => ownerOperations.completeReminder(r.id, true), (r) => r.title, 'Recordatorios completados');
    setRemBusy(false);
    if (n) { remSel.clear(); void load(); }
  }

  return (
    <>
      <PageHeader title="Operación" description="Todo lo que requiere atención del dueño, antes y después de la fiesta." />
      {error && !data ? <ErrorState message={error} retry={load} /> : !data ? <Loading /> : (
        <div className="flex flex-col gap-7">
          <StatGrid>
            <Stat label="Incidentes abiertos" value={activeIncidents.length} sub={activeIncidents.some((item) => item.severity === 'alta') ? 'Hay prioridades altas' : 'Sin prioridades altas'} tone={activeIncidents.some((item) => item.severity === 'alta') ? 'warn' : activeIncidents.length ? undefined : 'ok'} />
            <Stat label="Recordatorios activos" value={pendingReminders.length} sub={pendingReminders[0] ? `Próximo: ${dateTime(pendingReminders[0].remindAt)}` : 'Nada pendiente'} />
            <Stat label="Accesos a retirar" value={data.activeNonOwnerAccesses} sub={`${data.pendingInvitations} invitaciones pendientes`} />
          </StatGrid>
          <Card className="mt-4">
            <CardTitle>Sincronización de puerta y barra</CardTitle>
            <p className="mb-3 text-sm text-muted">Último estado recibido. Un celular sin señal puede tener operaciones nuevas.</p>
            {devices === null ? <p className="text-sm text-muted">No pudimos consultar los dispositivos.</p>
              : devices.length === 0 ? <p className="text-sm text-muted">Todavía no hay reportes de esta fiesta.</p>
              : <ul className="divide-y divide-line">{devices.map((d, index) => <li key={`${d.area}:${d.device}:${index}`} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span><b>{d.station || d.area}</b>{d.operator_name && ` · ${d.operator_name}`}</span>
                <span className="text-muted">{d.pending ? `${d.pending} por revisar o subir` : d.confirmed_at ? `Cola confirmada · ${dateTime(d.confirmed_at)}` : 'Sin pendientes reportados'} · {dateTime(d.seen_at)}</span>
              </li>)}</ul>}
          </Card>

          {error && <ErrorState title="No pudimos actualizar la operación." message={error} retry={load} />}

          <section aria-labelledby="incidentes-title">
            <SectionLabel id="incidentes-title">Incidentes para resolver</SectionLabel>
            {!activeIncidents.length ? (
              <EmptyState title="No hay incidentes abiertos">Los problemas automáticos desaparecen cuando resolvés su causa. También podés registrar algo que el sistema no detecte.</EmptyState>
            ) : (
              <ListBox>
                {activeIncidents.map((incident) => <IncidentRow key={incident.id} incident={incident} onChange={load} />)}
              </ListBox>
            )}
            <IncidentForm onCreated={load} />
            {!!data.incidents.some((item) => item.resolvedAt) && (
              <details className="mt-3">
                <summary className="min-h-11 cursor-pointer py-2.5 text-sm text-muted hover:text-ink">Ver incidentes manuales resueltos</summary>
                <ListBox>{data.incidents.filter((item) => item.resolvedAt).map((incident) => <IncidentRow key={incident.id} incident={incident} onChange={load} />)}</ListBox>
              </details>
            )}
          </section>

          <section aria-labelledby="recordatorios-title">
            <SectionLabel id="recordatorios-title">Recordatorios previos</SectionLabel>
            {!data.reminders.length ? (
              <EmptyState title="Todavía no hay recordatorios">Programá un aviso por mail para una tarea que tenga que estar lista antes del evento.</EmptyState>
            ) : (
              <><ListBox>
                <SelectAll sel={remSel} noun="recordatorios pendientes" />
                {data.reminders.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} onChange={load}
                  pick={pendingReminders.length > 1 && pendingReminders.some((r) => r.id === reminder.id) ? { on: remSel.has(reminder.id), toggle: () => remSel.toggle(reminder.id) } : undefined} />)}
              </ListBox>
              <BulkBar sel={remSel} noun="recordatorios"><Button size="sm" variant="primary" loading={remBusy} onClick={completeMany}>Completar</Button></BulkBar></>
            )}
            <ReminderForm eventStartsAt={data.event.startsAt} defaultEmail={user?.email ?? ''} onCreated={load} />
          </section>

          <CloseEvent data={data} onClosed={load} />
        </div>
      )}
    </>
  );
}

function Loading() {
  return <SkeletonGroup className="flex flex-col gap-5"><Skeleton className="h-28" /><Skeleton className="h-52" /><Skeleton className="h-52" /></SkeletonGroup>;
}

function IncidentRow({ incident, onChange }: { incident: OwnerIncident; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <ListRow className="items-start py-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className={`font-semibold ${incident.resolvedAt ? 'text-muted line-through' : ''}`}>{incident.title}</p>
          <Badge tone={severityTone[incident.severity]}>{severityLabel[incident.severity]}</Badge>
          {!incident.manual && <Badge>Automático</Badge>}
        </div>
        {incident.detail && <p className="mt-1 text-sm text-muted">{incident.detail}</p>}
        <p className="mt-1 text-xs text-faint">{dateTime(incident.createdAt)}</p>
      </div>
      <div className="flex gap-2">
        {incident.href && <LinkButton href={incident.href} size="sm">Resolver</LinkButton>}
        {incident.manual && <Button size="sm" variant="ghost" loading={busy} onClick={async () => {
          setBusy(true);
          const result = await ownerOperations.resolveIncident(incident.id, !incident.resolvedAt);
          setBusy(false);
          if (report(result, incident.resolvedAt ? 'Incidente reabierto' : 'Incidente resuelto')) onChange();
        }}>{incident.resolvedAt ? 'Reabrir' : 'Marcar resuelto'}</Button>}
      </div>
    </ListRow>
  );
}

function IncidentForm({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: '', detail: '', severity: 'media' as IncidentSeverity });
  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (form.title.trim().length < 3) return;
    setBusy(true);
    const result = await ownerOperations.createIncident(form);
    setBusy(false);
    if (report(result, 'Incidente registrado')) {
      setForm({ title: '', detail: '', severity: 'media' }); setOpen(false); onCreated();
    }
  }
  return (
    <details className="card group mt-3 p-0" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center px-5 font-semibold">Registrar un incidente manual</summary>
      <form onSubmit={submit} className="grid gap-3 border-t border-line px-5 py-5 sm:grid-cols-2">
        <Field label="Qué pasó" className="sm:col-span-2"><input className="input" maxLength={120} required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label="Prioridad"><select className="input" value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value as IncidentSeverity })}><option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option></select></Field>
        <Field label="Detalle" className="sm:col-span-2"><textarea className="input min-h-24 py-3" maxLength={1000} value={form.detail} onChange={(event) => setForm({ ...form, detail: event.target.value })} /></Field>
        <Button type="submit" variant="primary" loading={busy} disabled={form.title.trim().length < 3}>Registrar incidente</Button>
      </form>
    </details>
  );
}

function ReminderRow({ reminder, onChange, pick }: { reminder: EventReminder; onChange: () => void; pick?: { on: boolean; toggle: () => void } }) {
  const [busy, setBusy] = useState(false);
  const done = !!reminder.completedAt;
  const cancelled = !!reminder.cancelledAt;
  const state = cancelled ? 'Cancelado al cerrar' : done ? 'Completado' : reminder.queuedAt ? 'Aviso enviado' : new Date(reminder.remindAt) <= new Date() ? 'Por enviar' : 'Programado';
  return (
    <ListRow className="items-start py-4">
      {pick && <SelectBox checked={pick.on} onChange={pick.toggle} label={`Seleccionar ${reminder.title}`} />}
      <div className="mr-auto min-w-0">
        <div className="flex flex-wrap items-center gap-2"><p className={`font-semibold ${done || cancelled ? 'text-muted line-through' : ''}`}>{reminder.title}</p><Badge tone={done ? 'ok' : cancelled ? 'neutral' : reminder.queuedAt ? 'vio' : 'warn'}>{state}</Badge></div>
        {reminder.detail && <p className="mt-1 text-sm text-muted">{reminder.detail}</p>}
        <p className="mt-1 text-xs text-faint">{dateTime(reminder.remindAt)} · {reminder.recipientEmail}</p>
      </div>
      {!cancelled && <Button size="sm" variant="ghost" loading={busy} onClick={async () => {
        setBusy(true); const result = await ownerOperations.completeReminder(reminder.id, !done); setBusy(false);
        if (report(result, done ? 'Recordatorio reabierto' : 'Recordatorio completado')) onChange();
      }}>{done ? 'Reabrir' : 'Completar'}</Button>}
    </ListRow>
  );
}

function ReminderForm({ eventStartsAt, defaultEmail, onCreated }: { eventStartsAt: string; defaultEmail: string; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: '', detail: '', remindAt: '', recipientEmail: defaultEmail });
  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (!form.title.trim() || !form.remindAt || !form.recipientEmail.trim()) return;
    setBusy(true);
    const result = await ownerOperations.createReminder({ ...form, remindAt: new Date(form.remindAt).toISOString() });
    setBusy(false);
    if (report(result, 'Recordatorio programado')) {
      setForm({ ...form, title: '', detail: '', remindAt: '' }); setOpen(false); onCreated();
    }
  }
  // datetime-local trabaja en hora local: se arma con la hora del navegador, no con UTC.
  const lastLocal = new Date(new Date(eventStartsAt).getTime() - 60_000);
  const latest = new Date(lastLocal.getTime() - lastLocal.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  return (
    <details className="card group mt-3 p-0" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center px-5 font-semibold">Programar un recordatorio</summary>
      <form onSubmit={submit} className="grid gap-3 border-t border-line px-5 py-5 sm:grid-cols-2">
        <Field label="Tarea" className="sm:col-span-2"><input className="input" maxLength={120} required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Confirmar personal de puerta" /></Field>
        <Field label="Cuándo avisar"><input className="input" type="datetime-local" max={latest} required value={form.remindAt} onChange={(event) => setForm({ ...form, remindAt: event.target.value })} /></Field>
        <Field label="Mail que recibe el aviso"><input className="input" type="email" required value={form.recipientEmail} onChange={(event) => setForm({ ...form, recipientEmail: event.target.value })} /></Field>
        <Field label="Detalle" className="sm:col-span-2"><textarea className="input min-h-24 py-3" maxLength={1000} value={form.detail} onChange={(event) => setForm({ ...form, detail: event.target.value })} /></Field>
        <Button type="submit" variant="primary" loading={busy} disabled={!form.title.trim() || !form.remindAt || !form.recipientEmail.trim()}>Programar aviso</Button>
      </form>
    </details>
  );
}

function CloseEvent({ data, onClosed }: { data: OwnerOperationsSnapshot; onClosed: () => void }) {
  const phrase = `FINALIZAR ${data.event.name}`;
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const closed = data.event.status === 'finalizado';
  return (
    <Card as="section" className="border-bad/40">
      <CardTitle>{closed ? 'Evento finalizado' : 'Cerrar el evento'}</CardTitle>
      {closed ? <p className="text-sm text-muted">La venta está cerrada. Los accesos de organización, públicas, puerta y barra ya fueron retirados; los owners conservan el control y el historial.</p> : (
        <>
          <p className="text-sm text-muted">Finaliza la venta, retira {data.activeNonOwnerAccesses} accesos activos, cancela {data.pendingInvitations} invitaciones pendientes y detiene los recordatorios que falten. Los owners conservan acceso.</p>
          <Field label={`Escribí “${phrase}” para confirmar`} className="mt-4">
            <input className="input" autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
          </Field>
          <Button className="mt-4" variant="danger" loading={busy} disabled={confirmation !== phrase} onClick={async () => {
            setBusy(true); const result = await ownerOperations.closeEvent(confirmation); setBusy(false);
            if (result.ok) { toast(`Evento finalizado · ${result.value.accessesRevoked} accesos retirados`); setConfirmation(''); onClosed(); }
            else report(result, '');
          }}>Finalizar evento y retirar accesos</Button>
        </>
      )}
    </Card>
  );
}
