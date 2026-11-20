import { useEffect, useState } from 'react';
import { activeEventId, chooseEvent, markEventChosen, sandboxEventId } from '@/config/supabase';
import { navigate } from '../router';
import { useSession } from '@/lib/data';
import { events, hourOf, isPast, shortDate, type MyEvent } from '@/lib/data/supabase/events';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { recordError } from '@/lib/errorLog';

const STATUS: Record<MyEvent['status'], { label: string; tone: 'ok' | 'warn' | 'muted' }> = {
  en_venta: { label: 'En venta', tone: 'ok' },
  borrador: { label: 'Borrador', tone: 'muted' },
  pausada: { label: 'Venta pausada', tone: 'warn' },
  agotado: { label: 'Agotado', tone: 'warn' },
  finalizado: { label: 'Terminada', tone: 'muted' },
};
const FALLBACK = '/brand/mala-costumbre-ttf-board-800.webp';

/** "¿Qué fecha?": una tarjeta por fecha y "Nueva fecha" para los dueños. Al elegir, todo el panel pasa a esa fecha. */
export default function Fechas() {
  const { roles } = useSession();
  // Lo último que se vio se dibuja al instante; la lista fresca llega enseguida (es la misma consulta que lanzó el panel).
  const [list, setList] = useState<MyEvent[] | null>(() => events.cached());
  const [error, setError] = useState('');
  const [going, setGoing] = useState('');
  const load = async () => {
    setError('');
    const r = await events.mine();
    if (r.ok) setList(r.value);
    else if (!list) { setError(r.error); recordError(r.error, { area: 'fechas', source: 'my_events' }); }
  };
  useEffect(() => { void load(); }, []);

  const owner = roles.includes('owner') || !!list?.some((e) => e.roles.includes('owner'));
  const upcoming = (list ?? []).filter((e) => !isPast(e));
  const past = (list ?? []).filter((e) => isPast(e)).reverse();
  // Desde la puerta o la barra se vuelve a donde estaba (solo direcciones propias).
  const nextParam = new URLSearchParams(location.search).get('next') ?? '';
  const next = /^\/(panel|staff)(\/[a-z-]*)?$/.test(nextParam) ? nextParam : '/panel';
  const open = (e: MyEvent) => {
    // La fecha que ya está abierta no necesita recargar nada.
    if (e.id === activeEventId && next.startsWith('/panel')) { markEventChosen(); if (!navigate(next)) location.href = next; return; }
    setGoing(e.id); chooseEvent(e.id, next);
  };

  return (
    <div className="fechas">
      <header className="fechas-head">
        <h1 className="title-page">¿Qué fecha?</h1>
        <p className="mt-2 max-w-[56ch] text-[16px] text-pretty text-muted">
          Elegí la fiesta con la que vas a trabajar. Ventas, entradas, transferencias, puerta y barra muestran solo lo de esa fecha.
        </p>
        {sandboxEventId && <p className="mt-3 text-[14px] text-warn-ink">Estás en el entorno de pruebas: salí de la prueba para cambiar de fecha.</p>}
      </header>

      {error ? (
        <div className="fechas-error" role="alert">
          <p className="font-semibold">No pudimos traer las fechas.</p>
          <p className="text-sm text-muted">{error}</p>
          <Button variant="secondary" onClick={load}>Reintentar</Button>
        </div>
      ) : !list ? (
        <div className="fechas-grid" aria-busy="true" aria-label="Cargando fechas">
          {[0, 1].map((i) => <div key={i} className="fecha-card fecha-skeleton" />)}
        </div>
      ) : (
        <>
          <ul className="fechas-grid" role="list">
            {upcoming.map((e, i) => (
              <li key={e.id} className="flex flex-col gap-2">
                <EventCard first={i === 0} e={e} current={e.id === activeEventId} busy={going === e.id} disabled={!!sandboxEventId || (!!going && going !== e.id)} onOpen={() => open(e)} />
                {e.roles.includes('owner') && !sandboxEventId && <WebToggle e={e} onChanged={(web) => setList((l) => l?.map((x) => (x.id === e.id ? { ...x, web } : x)) ?? l)} />}
              </li>
            ))}
            {owner && !sandboxEventId && (
              <li>
                <a href="/panel/nueva-fecha" className="fecha-card fecha-new">
                  <span className="fecha-new-icon" aria-hidden><Icon name="plus" size={28} /></span>
                  <span className="flyer text-[30px]">Nueva fecha</span>
                  <span className="max-w-[28ch] text-center text-sm text-muted">Copiá entradas, carta y equipo de otra fecha y dejala lista para vender.</span>
                </a>
              </li>
            )}
          </ul>
          {upcoming.length === 0 && !owner && <p className="mt-6 text-muted">No tenés fechas próximas. Si sos del equipo, pedile a un dueño que te sume.</p>}
          {past.length > 0 && (
            <details className="fechas-past">
              <summary><span>Fechas pasadas ({past.length})</span><Icon name="chevron" size={16} /></summary>
              <ul className="fechas-grid mt-4" role="list">
                {past.map((e) => <li key={e.id}><EventCard e={e} current={e.id === activeEventId} busy={going === e.id} disabled={!!sandboxEventId || (!!going && going !== e.id)} onOpen={() => open(e)} /></li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function EventCard({ e, current, busy, disabled, onOpen, first = false }: { e: MyEvent; current: boolean; busy: boolean; disabled: boolean; onOpen: () => void; first?: boolean }) {
  const st = isPast(e) ? STATUS.finalizado : STATUS[e.status];
  const sold = e.sold ?? 0;
  const quota = e.quota ?? 0;
  const pct = quota > 0 ? Math.min(100, Math.round((sold * 100) / quota)) : 0;
  return (
    <button type="button" className="fecha-card" onClick={onOpen} disabled={disabled || busy} aria-current={current ? 'true' : undefined}
      aria-label={`${e.name}, ${shortDate(e.date)} ${hourOf(e.date)}, ${e.venue}. ${st.label}${current ? '. Es la fecha abierta ahora' : ''}`}>
      <span className="fecha-cover">
        <img src={e.cover || FALLBACK} alt="" width={800} height={450} loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : 'auto'} decoding="async" onError={(x) => { if (!x.currentTarget.src.endsWith(FALLBACK)) x.currentTarget.src = FALLBACK; }} />
        <span className={`fecha-status fecha-status-${st.tone}`}>{st.label}</span>
        {!e.web && e.status !== 'borrador' && <span className="fecha-hidden">Oculta en la web</span>}
        {current && <span className="fecha-here">Abierta ahora</span>}
      </span>
      <span className="fecha-body">
        <span className="fecha-date">{shortDate(e.date)}<span className="text-muted"> · {hourOf(e.date)}</span></span>
        <span className="fecha-name">{e.name}</span>
        <span className="fecha-venue"><Icon name="home" size={14} />{e.venue || 'Lugar a confirmar'}</span>
        {e.quota != null && (
          <span className="fecha-sales">
            <span className="fecha-bar" aria-hidden><span style={{ width: `${pct}%` }} /></span>
            <span className="fecha-nums"><b className="num">{sold.toLocaleString('es-AR')}</b> vendidas<span className="text-muted"> · {Math.max(0, quota - sold).toLocaleString('es-AR')} libres</span></span>
          </span>
        )}
        <span className="fecha-go">{busy ? 'Abriendo…' : current ? 'Seguir con esta fecha' : 'Abrir esta fecha'}<Icon name="chevron" size={16} /></span>
      </span>
    </button>
  );
}

/** Mostrar u ocultar la fecha en la web. Una fecha en borrador no aparece igual: hay que abrir la venta. */
function WebToggle({ e, onChanged }: { e: MyEvent; onChanged: (web: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const draft = e.status === 'borrador';
  async function change(web: boolean) {
    setBusy(true);
    const r = await events.setWebVisible(e.id, web);
    setBusy(false);
    if (!r.ok) { toast(r.error, 'bad'); return; }
    onChanged(web);
    toast(web ? 'La fecha aparece en la web.' : 'La fecha ya no aparece en la web.');
  }
  return (
    <div className="fecha-web">
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold">En la web</span>
        <span className="block text-[13px] text-muted">{draft ? 'Está en borrador: aparece cuando abras la venta.' : e.web ? 'Se ve en malacostumbrefest.com.ar' : 'Oculta: solo la ve el equipo'}</span>
      </span>
      <Switch checked={e.web && !draft} busy={busy} disabled={draft} label={`Mostrar ${e.name} en la web`} on="Visible" off="Oculta" onChange={(v) => void change(v)} />
    </div>
  );
}
