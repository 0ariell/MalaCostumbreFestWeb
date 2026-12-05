import { useEffect, useRef, useState } from 'react';
import { activeEventId, chooseEvent, markEventChosen, realEventId, sandboxEventId, slugOf } from '@/config/supabase';
import { navigate } from '../router';
import { isGuestOnly } from '../nav';
import { useSession } from '@/lib/data';
import { events, hourOf, isPast, shortDate, type MyEvent, type RetiredEvent } from '@/lib/data/supabase/events';
import { Icon, type IconName } from '@/components/ui/Icon';
import { money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import { recordError } from '@/lib/errorLog';
import { STATUS as S } from '@/lib/domain/status';
import { useConfirmDelete } from '@/components/ui/useConfirm';
import { LoadingState } from '@/components/ui/LoadingState';

const STATUS: Record<MyEvent['status'], { label: string; tone: 'ok' | 'warn' | 'muted' }> = {
  en_venta: { label: S.en_venta.label, tone: 'ok' },
  borrador: { label: S.borrador.label, tone: 'muted' },
  pausada: { label: S.cerrada.label, tone: 'warn' },
  agotado: { label: S.agotada.label, tone: 'warn' },
  finalizado: { label: S.terminada.label, tone: 'muted' },
};
const FALLBACK = '/brand/mala-costumbre-ttf-board-800.webp';

/** "¿Qué fecha?": una tarjeta por fecha y "Nueva fecha" para los dueños. Al elegir, todo el panel pasa a esa fecha. */
export default function Fechas() {
  const { roles, can } = useSession();
  // Lo último que se vio se dibuja al instante; la lista fresca llega enseguida (es la misma consulta que lanzó el panel).
  const [list, setList] = useState<MyEvent[] | null>(() => events.cached());
  const [error, setError] = useState('');
  const [going, setGoing] = useState('');
  // Sube al borrar una fecha: "Fechas borradas" se vuelve a pedir y aparece sin recargar.
  const [retiredVersion, setRetiredVersion] = useState(0);
  const load = async () => {
    setError('');
    const r = await events.mine();
    if (r.ok) setList(r.value);
    else if (!list) { setError(r.error); recordError(r.error, { area: 'fechas', source: 'my_events' }); }
  };
  useEffect(() => { void load(); }, []);

  // Invitado (solo mira, en todas sus fechas): las palabras del equipo (trabajar, transferencias, puerta…) no le dicen nada.
  const guest = list?.length ? list.every((e) => e.roles.every((r) => r === 'invitado')) : isGuestOnly(can);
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
  // Borrada la fecha: sale de la lista. Si era la abierta en este celular, se pasa a otra (los datos son por fecha).
  const removed = (e: MyEvent) => {
    const rest = (list ?? []).filter((x) => x.id !== e.id);
    setList(rest);
    setRetiredVersion((v) => v + 1);
    if (e.id === activeEventId) {
      const other = rest.find((x) => !isPast(x)) ?? rest[0];
      if (other) { setGoing(other.id); chooseEvent(other.id, '/panel/fechas'); }
    }
  };
  const menu = (e: MyEvent) => (
    <EventMenu e={e} onChange={(patch) => setList((l) => l?.map((x) => (x.id === e.id ? { ...x, ...patch } : x)) ?? l)}
      onEdit={() => { setGoing(e.id); chooseEvent(e.id, '/panel/evento'); }} onRemoved={() => removed(e)} />
  );

  return (
    <div className="fechas">
      <header className="fechas-head">
        <h1 className="title-page">¿Qué fecha?</h1>
        <p className="mt-2 max-w-[56ch] text-[16px] text-pretty text-muted">
          {guest ? 'Elegí qué fecha querés mirar. En cada una ves solo lo que te habilitaron.'
            : 'Elegí la fiesta con la que vas a trabajar. Ventas, entradas, transferencias, puerta y barra muestran solo lo de esa fecha.'}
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
        <><LoadingState label="Buscando tus fechas…" /><div className="fechas-grid" aria-busy="true" aria-label="Cargando fechas…">
          {[0, 1].map((i) => <div key={i} aria-hidden="true" className="fecha-card fecha-skeleton ui-skeleton" />)}
        </div></>
      ) : (
        <>
          <ul className="fechas-grid" role="list">
            {upcoming.map((e, i) => (
              <li key={e.id} className={`relative ${e.roles.includes('owner') && !sandboxEventId ? 'fecha-has-menu' : ''}`}>
                <EventCard first={i === 0} e={e} current={e.id === activeEventId} busy={going === e.id} disabled={!!sandboxEventId || (!!going && going !== e.id)} onOpen={() => open(e)} />
                {e.roles.includes('owner') && !sandboxEventId && menu(e)}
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
          {upcoming.length === 0 && !owner && <p className="mt-6 text-muted">{guest ? 'No tenés fechas próximas para mirar. Si te invitaron a una, pedile a quien te invitó que lo revise.' : 'No tenés fechas próximas. Si sos del equipo, pedile a un dueño que te sume.'}</p>}
          {owner && (list ?? []).filter((e) => e.revenue != null).length > 1 && <Compare list={(list ?? []).filter((e) => e.revenue != null)} />}
          {/* Sin "owner" (la base decide): lista lo que borró un dueño de alguna fecha. Si quien la borró ya no es dueño de ninguna, la restaura otro dueño. */}
          {!guest && !sandboxEventId && <RetiredList key={retiredVersion} onRestored={() => { void events.mine().then((r) => { if (r.ok) setList(r.value); }); }} />}
          {past.length > 0 && (
            <details className="fechas-past">
              <summary><span>Fechas pasadas ({past.length})</span><Icon name="chevron" size={16} /></summary>
              <ul className="fechas-grid mt-4" role="list">
                {past.map((e) => (
                  <li key={e.id} className={`relative ${e.roles.includes('owner') && !sandboxEventId ? 'fecha-has-menu' : ''}`}>
                    <EventCard e={e} current={e.id === activeEventId} busy={going === e.id} disabled={!!sandboxEventId || (!!going && going !== e.id)} onOpen={() => open(e)} />
                    {e.roles.includes('owner') && !sandboxEventId && menu(e)}
                  </li>
                ))}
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
            {e.revenue != null && (e.revenue > 0 || (e.inside ?? 0) > 0) && <span className="fecha-nums text-muted"><b className="num text-ink">{money(e.revenue)}</b> en entradas{(e.inside ?? 0) > 0 && <> · <b className="num text-ink">{(e.inside ?? 0).toLocaleString('es-AR')}</b> entraron</>}</span>}
          </span>
        )}
        <span className="fecha-go">{busy ? 'Abriendo…' : current ? 'Seguir con esta fecha' : 'Abrir esta fecha'}<Icon name="chevron" size={16} /></span>
      </span>
    </button>
  );
}

/**
 * Menú "⋯" de cada fecha (solo dueños): lo que se hace sobre una fecha sin tener que abrirla.
 * Arriba, interruptores de sí/no de cómo se ve en la web (no cierran el menú). La venta se abre y cierra en Inicio.
 * Abajo, acciones (copiar link, ver, editar, crear otra igual), que sí lo cierran.
 * Al final, aparte y en rojo, "Borrar la fecha": para siempre, escribiendo el nombre. Si tiene ventas o historial
 * queda deshabilitado con el motivo (lo dice el servidor en my_events, y lo vuelve a chequear al borrar).
 * Se cierra al tocar afuera o con Escape.
 */
function EventMenu({ e, onChange, onEdit, onRemoved }: { e: MyEvent; onChange: (patch: Partial<MyEvent>) => void; onEdit: () => void; onRemoved: () => void }) {
  const [openMenu, setOpenMenu] = useState(false);
  const { confirmDelete, dialog } = useConfirmDelete();
  const [busy, setBusy] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const draft = e.status === 'borrador';
  const ended = isPast(e);
  const publicUrl = `${location.origin}/fecha/${slugOf(e.date)}`;
  const online = !draft && e.web;
  useEffect(() => {
    if (!openMenu) return;
    const outside = (x: PointerEvent) => { if (!ref.current?.contains(x.target as Node)) setOpenMenu(false); };
    const esc = (x: KeyboardEvent) => { if (x.key === 'Escape') { setOpenMenu(false); ref.current?.querySelector<HTMLButtonElement>('.fecha-menu-btn')?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', esc);
    ref.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)')?.focus();
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); };
  }, [openMenu]);
  async function flip(key: string, job: () => Promise<{ ok: boolean; error?: string }>, done: string, patch: Partial<MyEvent>) {
    setBusy(key);
    const r = await job();
    setBusy('');
    if (!r.ok) { toast(r.error || 'No se pudo completar. Probá de nuevo.', 'bad'); return; }
    onChange(patch); toast(done);
  }
  // La fiesta principal es la que abre la web y el panel cuando nadie eligió fecha: no se ofrece borrarla.
  // Con ventas (decisión 013): si ya terminó y no queda plata en el aire, se puede "borrar con ventas" (se oculta para
  // todos, los registros quedan y se puede restaurar). Si falta algo, el motivo es lo que hay que resolver.
  const principal = e.id === realEventId;
  const withSales = !principal && !e.deletable && e.retireBlock !== undefined;
  const deleteBlock = principal ? 'Es la fiesta principal: la web y el panel arrancan en ella.'
    : e.deletable ? null : withSales ? e.retireBlock ?? null : e.deleteBlock || 'Tiene ventas o historial: no se puede borrar.';
  async function retire() {
    const ok = await confirmDelete({
      what: 'la fecha con sus ventas', name: e.name, okLabel: 'Borrar la fecha',
      detail: <><b className="text-ink">{e.name}</b> · {shortDate(e.date)}{e.venue ? ` · ${e.venue}` : ''}{e.revenue ? <> · {money(e.revenue)} cobrados</> : null}.</>,
      lead: 'Desaparece del panel para todo el equipo y de la web.',
      note: 'Las compras, pagos y entradas quedan guardados (la ley obliga a conservar los registros de cobros) y la podés restaurar desde "Fechas borradas". Los compradores siguen viendo sus compras en Mi cuenta.',
      ack: 'Ya devolví todo lo que había que devolver de esta fecha.',
    });
    if (!ok) { ref.current?.querySelector<HTMLButtonElement>('.fecha-menu-btn')?.focus(); return; }
    setBusy('borrar');
    const r = await events.retire(e.id, e.name);
    setBusy('');
    if (!r.ok) { toast(r.error || 'No se pudo borrar. Probá de nuevo.', 'bad'); return; }
    toast(`${e.name} (${shortDate(e.date)}) borrada. Sus ventas quedan guardadas.`);
    onRemoved();
  }
  async function remove() {
    setOpenMenu(false);
    if (deleteBlock) return;
    if (withSales) return retire();
    const ok = await confirmDelete({
      what: 'la fecha', name: e.name,
      detail: <><b className="text-ink">{e.name}</b> · {shortDate(e.date)}{e.venue ? ` · ${e.venue}` : ''}. Se borran también sus entradas y tandas, la carta, el equipo, las públicas, las invitaciones y lo que cargaste en Editar la web.</>,
    });
    if (!ok) { ref.current?.querySelector<HTMLButtonElement>('.fecha-menu-btn')?.focus(); return; }
    setBusy('borrar');
    const r = await events.remove(e.id, e.name);
    setBusy('');
    if (!r.ok) { toast(r.error || 'No se pudo borrar. Probá de nuevo.', 'bad'); return; }
    toast(`${e.name} (${shortDate(e.date)}) borrada.`);
    onRemoved();
  }
  async function copyLink() {
    setOpenMenu(false);
    try { await navigator.clipboard.writeText(publicUrl); toast('Link copiado'); } catch { toast(publicUrl, 'info'); }
  }
  const toggles: { key: string; icon: IconName; label: string; on: boolean; hint: string; disabled?: boolean; danger?: boolean; onToggle: () => void }[] = [];
  // La venta se abre y se cierra en un solo lugar: Inicio de la fecha (con "Programar").
  toggles.push({ key: 'web', icon: 'globe', label: 'En la web', on: e.web && !draft, disabled: draft || ended,
    hint: draft ? 'Está en borrador: aparece cuando abras la venta.' : e.web ? 'Se ve en la web. La venta no cambia.' : 'Oculta: solo la ve el equipo.',
    onToggle: () => void flip('web', () => events.options(e.id, { web: !e.web }), e.web ? 'La fecha ya no aparece en la web.' : 'La fecha aparece en la web.', { web: !e.web }) });
  toggles.push({ key: 'quedan', icon: 'chart', label: 'Decir cuántas quedan', on: e.showRemaining, disabled: ended,
    hint: e.showRemaining ? 'La tanda a la venta dice "Quedan N".' : 'La web no dice cuántas quedan.',
    onToggle: () => void flip('quedan', () => events.options(e.id, { showRemaining: !e.showRemaining }), e.showRemaining ? 'La web ya no dice cuántas quedan.' : 'La web dice cuántas quedan.', { showRemaining: !e.showRemaining }) });
  const actions: { key: string; icon: IconName; label: string; hint: string; disabled?: boolean; onSelect: () => void }[] = [
    { key: 'link', icon: 'copy', label: 'Copiar el link de la fecha', disabled: !online || ended, hint: online ? publicUrl.replace(/^https?:\/\//, '') : 'Mostrala en la web y abrí la venta para compartirla.', onSelect: () => void copyLink() },
    { key: 'ver', icon: 'search', label: 'Ver en la web', disabled: !online || ended, hint: 'Abre la web en esta fecha, en otra pestaña.', onSelect: () => { setOpenMenu(false); window.open(`/?fecha=${e.id}`, '_blank', 'noopener'); } },
    { key: 'editar', icon: 'edit', label: 'Editar los datos', hint: 'Nombre, día, lugar, portada y ajustes de venta.', onSelect: () => { setOpenMenu(false); onEdit(); } },
    { key: 'duplicar', icon: 'plus', label: 'Crear otra fecha igual', hint: 'Nueva fecha copiando entradas, carta y equipo de esta.', onSelect: () => { setOpenMenu(false); location.href = `/panel/nueva-fecha?desde=${e.id}`; } },
  ];
  return (
    <div ref={ref} className="fecha-menu">
      <button type="button" className="fecha-menu-btn" aria-haspopup="menu" aria-expanded={openMenu} aria-label={`Opciones de ${e.name}`} onClick={() => setOpenMenu((v) => !v)}>
        <Icon name="more" size={20} />
      </button>
      {openMenu && (
        <div role="menu" aria-label="Opciones de la fecha" className="fecha-menu-list">
          {toggles.map((t) => (
            <button key={t.key} type="button" role="menuitemcheckbox" aria-checked={t.on} disabled={t.disabled || !!busy} data-danger={t.danger || undefined} onClick={t.onToggle} className="fecha-menu-toggle">
              <Icon name={t.icon} size={18} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t.label}</span>
                <span className="block text-[13px] text-muted">{busy === t.key ? 'Guardando…' : t.hint}</span>
              </span>
              <span aria-hidden className={`fecha-switch ${t.on ? 'is-on' : ''} ${t.danger ? 'is-asking' : ''}`}><span /></span>
            </button>
          ))}
          <div role="separator" className="fecha-menu-sep" />
          {actions.map((it) => (
            <button key={it.key} type="button" role="menuitem" disabled={it.disabled || !!busy} onClick={it.onSelect}>
              <Icon name={it.icon} size={18} />
              <span className="min-w-0">
                <span className="block font-semibold">{it.label}</span>
                <span className="block text-[13px] text-muted">{it.hint}</span>
              </span>
            </button>
          ))}
          <div role="separator" className="fecha-menu-sep" />
          {/* Deshabilitado con aria-disabled (no disabled): sigue recibiendo el foco y se lee el motivo. */}
          <button type="button" role="menuitem" className="fecha-menu-delete" aria-disabled={!!deleteBlock || !!busy || undefined} onClick={() => { if (!deleteBlock && !busy) void remove(); }}>
            <Icon name="trash" size={18} />
            <span className="min-w-0">
              <span className="block font-semibold">{busy === 'borrar' ? 'Borrando…' : 'Borrar la fecha'}</span>
              <span className="block text-[13px] text-muted">{deleteBlock ?? (withSales ? 'Tiene ventas: se oculta para todos, las ventas quedan guardadas y se puede restaurar.' : 'Para siempre. Se puede porque no tiene ventas ni cobros.')}</span>
            </span>
          </button>
        </div>
      )}
      {dialog}
    </div>
  );
}

/** Comparar fechas: vendidas, recaudado y cuántos entraron, una fila por fecha (solo dueños y organizadores). */
function Compare({ list }: { list: MyEvent[] }) {
  const rows = list.slice().sort((a, b) => b.date.localeCompare(a.date));
  return (
    <details className="fechas-past">
      <summary><span>Comparar fechas ({rows.length})</span><Icon name="chevron" size={16} /></summary>
      <div className="table-wrap mt-4 overflow-x-auto rounded-[16px] border border-line">
        <table className="w-full min-w-[520px] text-left text-[14px]">
          <caption className="sr-only">Comparación entre fechas</caption>
          <thead><tr className="text-muted"><th className="px-4 py-3 font-semibold">Fecha</th><th className="px-4 py-3 text-right font-semibold">Vendidas</th><th className="px-4 py-3 text-right font-semibold">En entradas</th><th className="px-4 py-3 text-right font-semibold">Entraron</th><th className="px-4 py-3 text-right font-semibold">De las vendidas</th></tr></thead>
          <tbody>
            {rows.map((e) => {
              const sold = e.sold ?? 0, inside = e.inside ?? 0;
              return (
                <tr key={e.id} className="border-t border-line">
                  <td className="px-4 py-3"><span className="block font-semibold">{shortDate(e.date)}</span><span className="block text-[13px] text-muted">{e.venue || e.name}</span></td>
                  <td className="num px-4 py-3 text-right">{sold.toLocaleString('es-AR')}</td>
                  <td className="num px-4 py-3 text-right">{money(e.revenue ?? 0)}</td>
                  <td className="num px-4 py-3 text-right">{inside.toLocaleString('es-AR')}</td>
                  <td className="num px-4 py-3 text-right">{sold > 0 ? `${Math.round((inside * 100) / sold)} %` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Fechas borradas con ventas (decisión 013): siguen guardadas y un dueño de esa fecha la puede restaurar. */
function RetiredList({ onRestored }: { onRestored: () => void }) {
  const [rows, setRows] = useState<RetiredEvent[] | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { void events.retired().then((r) => setRows(r.ok ? r.value : [])); }, []);
  if (!rows?.length) return null;
  async function restore(e: RetiredEvent) {
    setBusy(e.id);
    const r = await events.restore(e.id);
    setBusy('');
    if (!r.ok) { toast(r.error || 'No se pudo restaurar. Probá de nuevo.', 'bad'); return; }
    setRows((l) => l?.filter((x) => x.id !== e.id) ?? l);
    toast(`${e.name} (${shortDate(e.date)}) restaurada: vuelve a estar en el panel.`);
    onRestored();
  }
  return (
    <details className="fechas-past">
      <summary><span>Fechas borradas ({rows.length})</span><Icon name="chevron" size={16} /></summary>
      <p className="mt-3 max-w-[60ch] text-[14px] text-muted">No aparecen en el panel ni en la web. Sus compras, pagos y entradas siguen guardados; si la restaurás, vuelve todo como estaba (también el equipo).</p>
      <ul className="mt-3 flex flex-col divide-y divide-line rounded-[16px] border border-line" role="list">
        {rows.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <span className="block font-semibold">{shortDate(e.date)} · {e.venue || e.name}</span>
              <span className="block text-[13px] text-muted">{e.paidOrders.toLocaleString('es-AR')} compras · {money(e.collected)} · borrada el {shortDate(e.retiredAt)}{e.retiredBy ? ` por ${e.retiredBy.split(' ')[0]}` : ''}</span>
            </span>
            <Button variant="secondary" size="sm" disabled={!!busy} onClick={() => void restore(e)}>{busy === e.id ? 'Restaurando…' : 'Restaurar'}</Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
