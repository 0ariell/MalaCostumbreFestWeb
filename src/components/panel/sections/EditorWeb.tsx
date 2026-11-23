/**
 * Panel → Entradas y web → Editar la web (solo dueños).
 * Opciones a la izquierda y la web en vivo a la derecha; en el celular, pestañas "Editar" y "Ver".
 * Dos alcances: "Toda la marca" (estilo, logo, preguntas, contacto) y cada fecha (textos, lineup, secciones, galería…).
 * Todo se guarda solo como borrador; la web cambia recién al tocar "Publicar". Contrato: src/lib/domain/webContent.ts.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/primitives';
import { report, toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/useConfirm';
import { activeEventId, realEventId } from '@/config/supabase';
import { events, isPast, shortDate, type MyEvent } from '@/lib/data/supabase/events';
import { webContent, type WebVersion } from '@/lib/data/supabase/webContent';
import { dateTime } from '@/lib/domain/money';
import { sanitizeBrand, sanitizeEvent, type WebBrand, type WebEvent } from '@/lib/domain/webContent';
import { useBackToClose } from '@/lib/hooks/navigation';
import { Menu } from './entradas/Menu';
import { BrandEditor } from './editorweb/BrandEditor';
import { EventEditor } from './editorweb/EventEditor';
import { changedParts, joinList } from './editorweb/model';
import { Preview, type Device } from './editorweb/Preview';
import { sanitizeFor, useWebDoc, type SaveState } from './editorweb/useWebDoc';
import { LoadError, PageHeader, SectionSkeleton } from './shared';
import '@/styles/entradas.css';
import '@/styles/editorweb.css';

const SCOPE_KEY = 'mc-editor-web-alcance';
const isLegacy = (id: string) => id === realEventId;
const eventLabel = (e: MyEvent) => `${shortDate(e.date)} · ${e.name}${e.venue ? ` en ${e.venue}` : ''}`;

function savedScope(): string | null {
  try { return localStorage.getItem(SCOPE_KEY); } catch { return null; }
}

export default function EditorWeb() {
  const [list, setList] = useState<MyEvent[] | null>(() => events.cached());
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<string | null>(null);
  const [tab, setTab] = useState<'editar' | 'ver'>('editar');
  const [device, setDevice] = useState<Device>('phone');

  const loadEvents = async () => {
    setError(null);
    const r = await events.mine();
    if (r.ok) setList(r.value); else if (!list) setError(r.error);
  };
  useEffect(() => { void loadEvents(); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  // Próximas primero (en orden), las terminadas al final.
  const sorted = list ? [...list].sort((a, b) => Number(isPast(a)) - Number(isPast(b)) || a.date.localeCompare(b.date)) : null;
  useEffect(() => {
    if (!sorted || scope) return;
    const kept = savedScope();
    const ok = (id: string | null) => !!id && (id === 'marca' || sorted.some((e) => e.id === id));
    setScope(ok(kept) ? kept! : sorted.some((e) => e.id === activeEventId) ? activeEventId : 'marca');
  }, [sorted, scope]);
  const choose = (s: string) => { setScope(s); try { localStorage.setItem(SCOPE_KEY, s); } catch { /* sin almacenamiento */ } };

  if (error && !list) return <><PageHeader title="Editar la web" /><LoadError message={error} retry={() => void loadEvents()} /></>;
  if (!sorted || !scope) return <><PageHeader title="Editar la web" /><SectionSkeleton /></>;

  // La vista previa muestra una fecha: la que se edita, o en "Toda la marca" la abierta (o la primera de la lista).
  const previewId = scope !== 'marca' ? scope : (sorted.find((e) => e.id === activeEventId) ?? sorted[0])?.id ?? realEventId;
  const select = (
    <select id="ew-scope" className="input" value={scope} onChange={(e) => choose(e.target.value)}>
      <option value="marca">Toda la marca (todas las fechas)</option>
      <optgroup label="Una fecha">
        {sorted.map((e) => <option key={e.id} value={e.id}>{eventLabel(e)}{isPast(e) ? ' (terminada)' : ''}</option>)}
      </optgroup>
    </select>
  );
  const scopeName = scope === 'marca' ? 'todas las fechas' : (() => { const e = sorted.find((x) => x.id === scope); return e ? shortDate(e.date) : 'esta fecha'; })();
  return (
    <div className="ew">
      <PageHeader title="Editar la web" />
      <ScopeEditor key={scope} scope={scope} legacy={scope !== 'marca' && isLegacy(scope)} previewId={previewId} scopeName={scopeName}
        select={select} tab={tab} onTab={setTab} device={device} onDevice={setDevice} />
    </div>
  );
}

function ScopeEditor({ scope, legacy, previewId, scopeName, select, tab, onTab, device, onDevice }: {
  scope: string; legacy: boolean; previewId: string; scopeName: string; select: ReactNode;
  tab: 'editar' | 'ver'; onTab: (t: 'editar' | 'ver') => void; device: Device; onDevice: (d: Device) => void;
}) {
  const w = useWebDoc(scope, legacy);
  const { confirm, dialog } = useConfirm();
  const [other, setOther] = useState<WebBrand | WebEvent | null>(null);
  const [busy, setBusy] = useState<'publish' | 'discard' | null>(null);
  const [history, setHistory] = useState(false);
  const isBrand = scope === 'marca';

  // La otra mitad de la vista previa: lo publicado (o lo de siempre) de la marca o de la fecha que se muestra.
  useEffect(() => {
    let alive = true;
    const otherScope = isBrand ? previewId : 'marca';
    void webContent.get(otherScope).then((r) => {
      if (!alive) return;
      const content = r.ok ? r.value.published : null;
      setOther(isBrand ? sanitizeEvent(content, isLegacy(previewId)) : sanitizeBrand(content));
    });
    return () => { alive = false; };
  }, [isBrand, previewId]);

  const ask = (title: string, text: string) => confirm({ title, text, ok: 'Quitar', danger: true });
  // Lo que se guarda y lo que ve la vista previa: siempre saneado (y el mismo objeto mientras no cambie nada).
  const saved = useMemo(() => (w.doc ? sanitizeFor(scope, w.doc, legacy) : null), [w.doc, scope, legacy]);
  const marca = useMemo(() => (isBrand ? (saved as WebBrand | null) : (other as WebBrand | null)) ?? sanitizeBrand(null), [isBrand, saved, other]);
  const fecha = useMemo(() => (isBrand ? (other as WebEvent | null) : (saved as WebEvent | null)) ?? sanitizeEvent(null, isLegacy(previewId)), [isBrand, saved, other, previewId]);

  /** Qué se edita, con el estado del guardado en la misma línea del rótulo. */
  const scopeBlock = (status?: ReactNode) => (
    <div className="ew-scope">
      <div className="ew-scope-head"><label htmlFor="ew-scope" className="ew-scope-label">Qué editás</label>{status}</div>
      {select}
    </div>
  );
  if (w.loadError) return <>{scopeBlock()}<div className="mt-4"><LoadError message={w.loadError} retry={() => void w.reload()} /></div></>;
  if (!w.doc || !w.loaded || !saved) return <>{scopeBlock()}<div className="mt-4"><SectionSkeleton /></div></>;

  async function publish() {
    if (!(await w.flush())) return toast('No se pudo guardar el borrador. Revisá la conexión y probá de nuevo.', 'bad');
    const parts = changedParts(isBrand ? 'marca' : 'fecha', saved!, w.loaded!.published);
    const ok = await confirm({
      title: '¿Publicar los cambios?',
      text: <>
        <p>Se ven en la web de {scopeName} apenas confirmes.</p>
        <p className="mt-2 text-ink">{parts.length ? <>Cambia {joinList(parts)}.</> : 'Es igual a lo que ya está publicado.'}</p>
        <p className="mt-2">Si algo no te gusta, después podés volver a la versión anterior desde Historial.</p>
      </>,
      ok: 'Publicar',
    });
    if (!ok) return;
    setBusy('publish');
    const r = await webContent.publish(scope);
    setBusy(null);
    if (report(r, 'Publicado: la web ya muestra los cambios.', 'editor web')) await w.reload();
  }

  async function discard() {
    const ok = await confirm({ title: '¿Descartar los cambios?', text: 'El borrador vuelve a lo que está publicado. Lo que cambiaste y no publicaste se pierde.', ok: 'Descartar', danger: true });
    if (!ok) return;
    setBusy('discard');
    await w.cancelPending();
    const r = await webContent.discard(scope);
    setBusy(null);
    if (report(r, 'Listo: volviste a lo publicado.', 'editor web')) await w.reload();
  }

  async function restore(v: WebVersion) {
    const ok = await confirm({
      title: 'Volver a esta versión',
      text: `La versión publicada el ${dateTime(v.at)} queda como borrador para que la revises${w.hasDraft ? ' (reemplaza el borrador de ahora)' : ''}. La web no cambia hasta que publiques.`,
      ok: 'Volver a esta',
    });
    if (!ok) return;
    await w.cancelPending();
    const r = await webContent.restore(v.id);
    if (!r.ok) return void report(r, '', 'editor web');
    w.replaceSaved(r.value);
    setHistory(false);
    toast('Quedó como borrador. Revisala en la vista previa y publicá.');
  }

  const menu = [
    { key: 'historial', label: 'Historial', icon: 'history' as const, hint: w.loaded.versions.length ? `${w.loaded.versions.length} ${w.loaded.versions.length === 1 ? 'versión publicada' : 'versiones publicadas'}` : 'Todavía no se publicó nada', onSelect: () => setHistory(true) },
    { key: 'descartar', label: 'Descartar cambios', icon: 'undo' as const, hint: 'Volver a lo publicado', danger: true, disabled: !w.hasDraft || busy !== null, onSelect: () => void discard() },
  ];

  return (
    <>
      <div className="ew-toolbar">
        {scopeBlock(<SaveStatus save={w.save} hasDraft={w.hasDraft} error={w.saveError} retry={() => void w.flush()} />)}
        <div className="ew-toolbar-actions">
          {/* Celular: Editar / Ver al lado de Publicar, siempre a mano. */}
          <div className="ew-tabs" role="tablist" aria-label="Editor">
            {(['editar', 'ver'] as const).map((t) => (
              <button key={t} type="button" role="tab" id={`ew-tab-${t}`} aria-selected={tab === t} aria-controls={`ew-pane-${t}`} className="ew-tab" onClick={() => onTab(t)}>
                <Icon name={t === 'editar' ? 'edit' : 'globe'} size={17} />{t === 'editar' ? 'Editar' : 'Ver'}
              </button>
            ))}
          </div>
          <Menu label="Más opciones del editor" items={menu} />
          <Button variant="primary" onClick={() => void publish()} loading={busy === 'publish'} disabled={!w.hasDraft && w.save !== 'pending' && w.save !== 'saving'}>Publicar</Button>
        </div>
      </div>

      <div className="ew-layout" data-tab={tab}>
        <div id="ew-pane-editar" role="tabpanel" aria-labelledby="ew-tab-editar" className="ew-pane ew-pane-edit">
          {isBrand
            ? <BrandEditor brand={w.doc as WebBrand} update={(fn) => w.update((d) => fn(d as WebBrand))} ask={ask} />
            : <EventEditor ev={w.doc as WebEvent} brand={marca} update={(fn) => w.update((d) => fn(d as WebEvent))} ask={ask} />}
        </div>
        <div id="ew-pane-ver" role="tabpanel" aria-labelledby="ew-tab-ver" className="ew-pane ew-pane-view">
          <PreviewSlot eventId={previewId} marca={marca} fecha={fecha} device={device} onDevice={onDevice} />
        </div>
      </div>

      <HistoryModal open={history} onClose={() => setHistory(false)} versions={w.loaded.versions} onRestore={(v) => void restore(v)} />
      {dialog}
    </>
  );
}

/** En la compu la vista previa entra entera en la columna; en el celular ocupa el ancho y se desliza. */
function PreviewSlot(props: Omit<Parameters<typeof Preview>[0], 'fitHeight'>) {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return <Preview {...props} fitHeight={wide} />;
}

function SaveStatus({ save, hasDraft, error, retry }: { save: SaveState; hasDraft: boolean; error: string | null; retry: () => void }) {
  if (save === 'error') {
    return <span className="ew-status" data-tone="bad" role="status">
      <i aria-hidden />No se guardó<button type="button" className="ew-link" onClick={retry} title={error ?? undefined}>Reintentar</button>
    </span>;
  }
  const [tone, text, sub] = save === 'pending' || save === 'saving' ? ['busy', 'Guardando…', ''] as const
    : hasDraft ? ['warn', 'Guardado', 'falta publicar'] as const
    : ['ok', 'Igual que la web', ''] as const;
  return <span className="ew-status" data-tone={tone} role="status" aria-live="polite"><i aria-hidden />{text}{sub && <small>· {sub}</small>}</span>;
}

function HistoryModal({ open, onClose, versions, onRestore }: { open: boolean; onClose: () => void; versions: WebVersion[]; onRestore: (v: WebVersion) => void }) {
  useBackToClose(open, onClose);
  return (
    <Modal open={open} onClose={onClose} title="Historial">
      <p className="text-[15px] text-muted">Cada vez que se publica queda una versión. "Volver a esta" la deja como borrador para revisarla antes de publicar.</p>
      {versions.length
        ? <ol className="ew-history">
            {versions.map((v, i) => (
              <li key={v.id}>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold num">{dateTime(v.at)}{i === 0 && <span className="ew-tag ml-2">En la web</span>}</span>
                  <span className="block text-[13px] text-muted">Publicó {v.by}</span>
                </span>
                {i > 0 && <Button size="sm" onClick={() => onRestore(v)}>Volver a esta</Button>}
              </li>
            ))}
          </ol>
        : <p className="ew-hint">Todavía no se publicó nada. La primera vez que publiques, va a aparecer acá.</p>}
    </Modal>
  );
}
