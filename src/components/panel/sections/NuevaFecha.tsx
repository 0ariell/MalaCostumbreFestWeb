import { useEffect, useRef, useState, type FormEvent } from 'react';
import { activeEventId, chooseEvent } from '@/config/supabase';
import { useRefs } from '@/lib/data/refs';
import type { EventInfo } from '@/lib/domain/types';
import { argentinaToIso, dayOf, events, isPast, shortDate, type CopyOptions, type MyEvent } from '@/lib/data/supabase/events';
import { time as hourOf } from '@/lib/domain/money';
import { Button, LinkButton } from '@/components/ui/Button';
import { Choice, Field, ToggleRow } from '@/components/ui/primitives';
import { SectionSkeleton } from './shared';
import { Icon } from '@/components/ui/Icon';
import { venues, type Venue } from '@/lib/data/supabase/venues';
import { venueSummary } from './LugarCard';

const COPY_LABELS: { key: keyof CopyOptions; label: string; detail: string }[] = [
  { key: 'entradas', label: 'Entradas y precios', detail: 'Los mismos tipos, tandas, precios y cupos, sin ventas. Después los ajustás en Precios y entradas.' },
  { key: 'barra', label: 'Carta de la barra', detail: 'Productos, precios y costos.' },
  { key: 'equipo', label: 'Equipo y públicas', detail: 'Copia los accesos y códigos habilitados del equipo a esta fiesta.' },
  { key: 'comisiones', label: 'Comisiones y objetivos', detail: 'Las reglas de comisión y los premios por objetivo de las públicas.' },
  { key: 'bloqueados', label: 'Personas bloqueadas', detail: 'Tampoco van a poder comprar ni entrar a esta fecha.' },
];

/** Crear una fecha: datos básicos, qué copiar de otra fecha y listo. Nace en borrador; la "Puesta en marcha" dice qué falta para vender. */
function NuevaFechaBody({ event }: { event: Partial<EventInfo> }) {
  const db = { event };
  const [step, setStep] = useState<1 | 2>(1);
  const [mine, setMine] = useState<MyEvent[] | null>(null);
  const [form, setForm] = useState(() => ({
    name: db.event.name || 'Mala Costumbre', day: '', hour: '23:00', end: '', venue: db.event.venue ?? '', address: db.event.address ?? '',
    capacity: db.event.capacity || 400, minAge: db.event.minAge || 18, doorsOpen: db.event.doorsOpen || '',
  }));
  // "Crear otra fecha igual" desde el menú ⋯ de ¿Qué fecha? llega con ?desde=<fecha>.
  const desde = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('desde') : null;
  const [from, setFrom] = useState(desde || activeEventId);
  const [copy, setCopy] = useState<CopyOptions>({ entradas: true, barra: true, equipo: Boolean(desde), comisiones: true, bloqueados: Boolean(desde) });
  // ¿Qué manejamos nosotros en esta fecha? En algunos lugares la barra (o la puerta) es del boliche.
  const [bar, setBar] = useState(true);
  const [door, setDoor] = useState(true);
  // Cómo se ve en la web cuando abran la venta (no se copia de la otra fecha).
  const [web, setWeb] = useState(true);
  const [showRemaining, setShowRemaining] = useState(false);
  const [cover, setCover] = useState<{ url: string | null; preview: string | null; busy: boolean; error: string }>({ url: null, preview: null, busy: false, error: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Lugares guardados (F6.4): si se elige uno, la fecha nace con sus entradas, tandas, precios y plano.
  const [saved, setSaved] = useState<Venue[]>([]);
  const [venueId, setVenueId] = useState('');
  const [useVenue, setUseVenue] = useState(true);
  // Si la fecha se creó pero el lugar no se pudo cargar, se ofrece ir igual (se carga después desde Datos del evento).
  const [created, setCreated] = useState('');
  const place = saved.find((v) => v.id === venueId);
  const fromVenue = Boolean(place && useVenue);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => { void events.mine().then((r) => {
    if (!r.ok) return;
    const own = r.value.filter((e) => e.roles.includes('owner'));
    setMine(own);
    const src = desde ? own.find((e) => e.id === desde) : null;
    if (!src) return;
    // Todo sale de la fecha que se copia, no de la que está abierta: dirección, puertas y horario incluidos.
    setForm((f) => ({ ...f, name: src.name || f.name, venue: src.venue || f.venue, capacity: src.capacity || f.capacity, address: '', doorsOpen: '', hour: hourOf(src.date) }));
    void events.placeOf(src.id).then((p) => { if (p.ok) setForm((f) => ({ ...f, address: f.address || p.value.address, doorsOpen: f.doorsOpen || p.value.doorsOpen, minAge: p.value.minAge || f.minAge })); });
  }); }, []);
  useEffect(() => { void venues.list().then((r) => { if (r.ok) setSaved(r.value); }); }, []);
  function pickVenue(id: string) {
    setVenueId(id);
    const v = saved.find((x) => x.id === id);
    if (v) set({ venue: v.name, ...(v.address ? { address: v.address } : {}), ...(v.capacity ? { capacity: v.capacity } : {}) });
  }
  useEffect(() => () => { if (cover.preview) URL.revokeObjectURL(cover.preview); }, [cover.preview]);
  useEffect(() => { titleRef.current?.focus(); }, [step]);

  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setError(''); };
  const today = dayOf(new Date().toISOString());
  const startsAt = form.day && /^\d{2}:\d{2}$/.test(form.hour) ? argentinaToIso(form.day, form.hour) : '';
  const sources = (mine ?? []).slice().sort((a, b) => Number(isPast(a)) - Number(isPast(b)) || b.date.localeCompare(a.date));

  async function pickCover(file: File | undefined) {
    if (!file) return;
    if (cover.preview) URL.revokeObjectURL(cover.preview);
    const preview = URL.createObjectURL(file);
    setCover({ url: null, preview, busy: true, error: '' });
    const r = await events.uploadCover(file);
    setCover({ url: r.ok ? r.value : null, preview: r.ok ? preview : null, busy: false, error: r.ok ? '' : r.error });
  }

  function next(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setError('Poné un nombre.');
    if (!form.day) return setError('Elegí el día.');
    if (!startsAt || new Date(startsAt).getTime() < Date.now()) return setError('Ese día y hora ya pasaron.');
    if (!(form.capacity >= 1)) return setError('El aforo tiene que ser de al menos 1 persona.');
    if (cover.busy) return setError('Esperá a que termine de subir la portada.');
    setStep(2);
  }

  async function create() {
    setError('');
    const end = form.end ? new Date(`${form.end}:00-03:00`) : null;
    if (end && (!Number.isFinite(end.getTime()) || end.getTime() <= Date.parse(startsAt))) return setError('El fin de la noche tiene que ser posterior al inicio.');
    setBusy(true);
    const r = await events.create(from, { ...form, startsAt, endsAt: end?.toISOString(), cover: cover.url, bar, door, web, showRemaining }, { ...copy, entradas: copy.entradas && !fromVenue, barra: copy.barra && bar });
    if (!r.ok) { setBusy(false); setError(r.error); return; }
    if (place && fromVenue) {
      const a = await venues.apply(r.value, place.id);
      if (!a.ok) { setBusy(false); setCreated(r.value); setError(`La fecha se creó, pero no se pudieron cargar las entradas de ${place.name}: ${a.error} Podés cargarlas desde Datos del evento.`); return; }
    }
    chooseEvent(r.value, '/panel/estado');
  }

  return (
    <div className="fechas nueva-fecha">
      <a href="/panel/fechas" className="fechas-back"><Icon name="chevron" size={16} className="rotate-180" />Fechas</a>
      <p className="nueva-steps" aria-label={`Paso ${step} de 2`}><span aria-current={step === 1 ? 'step' : undefined}>1 · Datos</span><span aria-current={step === 2 ? 'step' : undefined}>2 · Qué copiamos</span></p>
      <h1 ref={titleRef} tabIndex={-1} className="title-page outline-none">{step === 1 ? 'Nueva fecha' : 'Qué copiamos'}</h1>

      {step === 1 ? (
        <form className="nueva-form" onSubmit={next} noValidate>
          <div className="nueva-cover">
            <button type="button" className="nueva-cover-drop" onClick={() => fileRef.current?.click()} aria-describedby="cover-hint">
              {cover.preview ? <img src={cover.preview} alt="Portada elegida" /> : <span className="flex flex-col items-center gap-2 text-muted"><Icon name="plus" size={26} /><span className="font-semibold text-ink">Subir portada</span></span>}
              {cover.busy && <span className="nueva-cover-busy">Subiendo…</span>}
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(x) => pickCover(x.target.files?.[0])} />
            <p id="cover-hint" className={`text-[13px] ${cover.error ? 'text-bad-ink' : 'text-muted'}`}>{cover.error || 'El flyer o una foto (JPG, PNG o WEBP, hasta 5 MB). Es la imagen de la tarjeta de la fecha. Podés cambiarla después.'}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre" className="sm:col-span-2"><input className="input" value={form.name} onChange={(x) => set({ name: x.target.value })} autoComplete="off" /></Field>
            <Field label="Día"><input className="input num" type="date" required min={today} value={form.day} onChange={(x) => set({ day: x.target.value })} /></Field>
            <Field label="Hora de inicio" hint="Hora argentina. Antes de las 8 cuenta como madrugada de esa noche (27 a la 01:15 = sábado 28)."><input className="input num" type="time" required value={form.hour} onChange={(x) => set({ hour: x.target.value })} /></Field>
            <Field label="Fin de la noche" hint="Hora argentina. Si se deja vacío se usan 18 horas desde el inicio."><input className="input num" type="datetime-local" value={form.end} onChange={(e) => set({ end: e.target.value })} /></Field>
            {saved.length > 0 && (
              <Field label="Lugar guardado" hint={place ? `${venueSummary(place)}. Completa lugar, dirección y aforo, y trae sus entradas, precios y plano.` : 'Completa lugar, dirección y aforo, y trae sus entradas, precios y plano.'} className="sm:col-span-2">
                <select className="input" value={venueId} onChange={(x) => pickVenue(x.target.value)}>
                  <option value="">Ninguno (cargar a mano)</option>
                  {saved.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </Field>
            )}
            <Field label="Lugar"><input className="input" value={form.venue} onChange={(x) => set({ venue: x.target.value })} placeholder="Nombre del lugar" /></Field>
            <Field label="Apertura de puertas" hint="Por ejemplo: 00:30"><input className="input num" value={form.doorsOpen} onChange={(x) => set({ doorsOpen: x.target.value })} /></Field>
            <Field label="Dirección" hint="Calle y número, como en Google Maps." className="sm:col-span-2"><input className="input" value={form.address} onChange={(x) => set({ address: x.target.value })} /></Field>
            <Field label="Aforo" hint="Personas"><input className="input num" type="number" inputMode="numeric" min={1} value={form.capacity} onChange={(x) => set({ capacity: Number(x.target.value) })} /></Field>
            <Field label="Edad mínima"><input className="input num" type="number" inputMode="numeric" min={0} value={form.minAge} onChange={(x) => set({ minAge: Number(x.target.value) })} /></Field>
          </div>
          {error && <p role="alert" className="text-[14px] font-medium text-bad-ink">{error}</p>}
          <div className="nueva-actions">
            <LinkButton href="/panel/fechas" variant="ghost">Cancelar</LinkButton>
            <Button type="submit" variant="primary" disabled={cover.busy}>Seguir</Button>
          </div>
        </form>
      ) : (
        <div className="nueva-form">
          <p className="max-w-[60ch] text-[16px] text-muted">
            {form.name} · <b className="text-ink">{shortDate(startsAt)} {form.hour}</b> · {form.venue || 'lugar a confirmar'}. Para no cargar todo de cero, copiamos lo que elijas de otra fecha.
          </p>
          {sources.length > 1 && (
            <Choice name="copiar-de" label="Copiar de" value={from} onChange={setFrom}
              options={sources.slice(0, 4).map((e) => ({ value: e.id, label: `${shortDate(e.date)} · ${e.venue || e.name}`, detail: e.name }))} columns={2} />
          )}
          <div className="flex flex-col gap-2">
            <ToggleRow label="Manejamos la barra" detail={bar ? 'Cobramos la barra con el sistema: carta, cajas y saldo de las entradas.' : 'La maneja el lugar: no aparece nada de barra.'} checked={bar} onChange={setBar} />
            <ToggleRow label="Manejamos la puerta" detail={door ? 'Escaneamos los QR en la entrada.' : 'La maneja el lugar: no aparece nada de puerta.'} checked={door} onChange={setDoor} />
          </div>
          <p className="text-[14px] text-muted">Lo que no manejen no aparece en el panel de esta fecha. Se puede cambiar después en "Datos del evento".</p>
          <div className="flex flex-col gap-2">
            <ToggleRow label="Mostrarla en la web" detail={web ? 'Aparece en la web cuando abras la venta.' : 'Queda oculta en la web aunque abras la venta (por ejemplo, para venderla solo por link).'} checked={web} onChange={setWeb} />
            <ToggleRow label="Decir cuántas quedan" detail={showRemaining ? 'La tanda a la venta dice "Quedan N".' : 'La web no dice cuántas quedan.'} checked={showRemaining} onChange={setShowRemaining} />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2" aria-label="Plantillas para copiar">
              <Button variant="secondary" onClick={() => setCopy({ entradas: true, barra: false, equipo: false, comisiones: false, bloqueados: false })}>Solo entradas</Button>
              <Button variant="secondary" onClick={() => setCopy({ entradas: true, barra: true, equipo: true, comisiones: true, bloqueados: true })}>Operación completa</Button>
            </div>
            {place && (
              <ToggleRow label={`Entradas, precios y plano de ${place.name}`} detail={useVenue ? `${venueSummary(place)}, sin ventas. Reemplaza "Entradas y precios" de la otra fecha.` : 'No se usan: las entradas salen de la fecha que copiás.'} checked={useVenue} onChange={setUseVenue} />
            )}
            {COPY_LABELS.filter((c) => (c.key !== 'barra' || bar) && (c.key !== 'entradas' || !fromVenue)).map((c) => <ToggleRow key={c.key} label={c.label} detail={c.detail} checked={copy[c.key]} onChange={(v) => setCopy((s) => ({ ...s, [c.key]: v }))} />)}
          </div>
          <p className="text-[14px] text-muted">La fecha nace en <b className="text-ink">borrador</b>: no aparece en la web hasta que abras la venta. Al crearla, el panel pasa a esta fecha y te muestra qué falta para vender.</p>
          {error && <p role="alert" className="text-[14px] font-medium text-bad-ink">{error}</p>}
          <div className="nueva-actions">
            {created ? (
              <Button variant="primary" onClick={() => chooseEvent(created, '/panel/evento')}>Ir a la fecha nueva</Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => setStep(1)} disabled={busy}>Volver</Button>
                <Button variant="primary" onClick={create} loading={busy}>Crear fecha</Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Los datos de la fecha actual solo sirven para sugerir nombre, lugar y capacidad (F5.4: de los datos básicos
 * compartidos). Si no se pueden traer (o todavía no hay ninguna fecha), se arranca con el formulario vacío.
 */
export default function NuevaFecha() {
  const refs = useRefs();
  if (!refs.data && !refs.error) return <SectionSkeleton />;
  return <NuevaFechaBody event={refs.data?.event ?? {}} />;
}
