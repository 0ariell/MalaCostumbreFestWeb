/**
 * Panel → Entradas y web → Editar la web (solo dueños). Patrones y por qué: docs/editor-web.md.
 *
 * - Barra de arriba: qué se edita (Toda la marca o una fecha), "Cambios sin publicar: N", deshacer/rehacer, celular o compu
 *   y Publicar (la acción principal), que abre "Qué cambia" antes de publicar.
 * - Izquierda, el esquema de la página (secciones en orden, ojo y manija) con Estilo y Datos de la marca arriba;
 *   tocar una fila entra a sus ajustes. Derecha, la web real en un iframe.
 * - Selección en los dos sentidos: tocar algo en la vista previa abre su campo; enfocar un campo lleva la vista previa ahí.
 * - Celular: "Editar" muestra el esquema; "Ver" pone la web a pantalla completa y tocar algo abre sus ajustes en una hoja.
 * Todo se guarda solo como borrador; la web cambia recién al publicar. Contrato: src/lib/domain/webContent.ts.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { EIcon as Icon } from './editorweb/icons';
import { Modal } from '@/components/ui/primitives';
import { report, toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/useConfirm';
import { activeEventId, realEventId } from '@/config/supabase';
import { events, isPast, shortDate, type MyEvent } from '@/lib/data/supabase/events';
import { webContent, type WebVersion } from '@/lib/data/supabase/webContent';
import { dateTime } from '@/lib/domain/money';
import { effectiveTheme, sanitizeBrand, sanitizeEvent, SITE_BRAND, type WebBrand, type WebEvent, type WebEventTexts } from '@/lib/domain/webContent';
import { changeCanvasBlock, type WebLayout } from '@/lib/domain/webLayout';
import { useBackToClose } from '@/lib/hooks/navigation';
import { Menu } from './entradas/Menu';
import { ChangesSheet } from './editorweb/ChangesSheet';
import { documentFits, encodeWebBackup, MAX_BACKUP_BYTES, publicationWarnings, readWebBackup } from './editorweb/backup';
import { describeChanges } from './editorweb/diff';
import { changedParts } from './editorweb/model';
import { LayoutInspector } from './editorweb/LayoutInspector';
import type { UpdateLayout } from './editorweb/LayoutOutline';
import { BrandNode, EventNode } from './editorweb/Nodes';
import { BrandOutline, EventOutline, OutlineSelection } from './editorweb/Outline';
import { DeviceSwitch, Preview, type Device, type PreviewApi, type PreviewVersion } from './editorweb/Preview';
import { NODES, nodeOf, scopeOf, searchSettings, TEXT_FIELDS, type NodeId } from './editorweb/targets';
import { sanitizeFor, useWebDoc, type SaveState } from './editorweb/useWebDoc';
import { LoadError, PageHeader, SectionSkeleton } from './shared';
import { LoadingGlyph } from '@/components/ui/LoadingState';
import '@/styles/entradas.css';
// Los estilos del editor bajan solo al entrar (plan F5.6), no con todo el panel.
import editorCss from '@/styles/editorweb.css?url';
import { useStylesheet } from '@/lib/hooks/useStylesheet';

const SCOPE_KEY = 'mc-editor-web-alcance';
const isLegacy = (id: string) => id === realEventId;
const eventLabel = (e: MyEvent) => `${shortDate(e.date)} · ${e.name}${e.venue ? ` en ${e.venue}` : ''}`;

function savedScope(): string | null {
  try { return localStorage.getItem(SCOPE_KEY); } catch { return null; }
}

function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export default function EditorWebPage() {
  return useStylesheet(editorCss) ? <EditorWeb /> : <SectionSkeleton label="Abriendo el editor…" />;
}

function EditorWeb() {
  const [list, setList] = useState<MyEvent[] | null>(() => events.cached());
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [tab, setTab] = useState<'editar' | 'ver'>('editar');
  const [device, setDevice] = useState<Device>('phone');
  const [brandPreview, setBrandPreview] = useState<string | null>(null);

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
  const choose = (s: string, target: string | null = null) => {
    setScope(s);
    setPending(target);
    try { localStorage.setItem(SCOPE_KEY, s); } catch { /* sin almacenamiento */ }
  };

  if (error && !list) return <><PageHeader title="Editar la web" /><LoadError message={error} retry={() => void loadEvents()} /></>;
  if (!sorted || !scope) return <><PageHeader title="Editar la web" /><SectionSkeleton /></>;

  // La vista previa muestra una fecha: la que se edita, o en "Toda la marca" la abierta (o la primera de la lista).
  const previewId = scope !== 'marca' ? scope : (sorted.find((e) => e.id === brandPreview) ?? sorted.find((e) => e.id === activeEventId) ?? sorted[0])?.id ?? realEventId;
  const previewEvent = sorted.find((e) => e.id === previewId);
  const select = (change: (scope: string) => void) => (
    <select id="ew-scope" className="input" value={scope} onChange={(e) => change(e.target.value)}>
      <option value="marca">Toda la marca (todas las fechas)</option>
      <optgroup label="Una fecha">
        {sorted.map((e) => <option key={e.id} value={e.id}>{eventLabel(e)}{isPast(e) ? ' (terminada)' : ''}</option>)}
      </optgroup>
    </select>
  );
  const scopeName = scope === 'marca' ? 'todas las fechas' : previewEvent ? shortDate(previewEvent.date) : 'esta fecha';
  const previewPicker = scope === 'marca' && sorted.length > 1 ? (
    <label className="ew-preview-picker"><span>Fecha de la vista previa</span>
      <select className="input" value={previewId} onChange={(e) => setBrandPreview(e.target.value)}>
        {sorted.map((e) => <option value={e.id} key={e.id}>{eventLabel(e)}</option>)}
      </select>
    </label>
  ) : null;
  return (
    <div className="ew" data-tab={tab}>
      <PageHeader title="Editar la web" />
      <ScopeEditor key={scope} scope={scope} legacy={scope !== 'marca' && isLegacy(scope)} previewId={previewId} scopeName={scopeName}
        previewName={previewEvent ? shortDate(previewEvent.date) : 'la fecha'} cover={previewEvent?.cover ?? null}
        select={select} tab={tab} onTab={setTab} device={device} onDevice={setDevice}
        pending={pending} onPendingDone={() => setPending(null)} onSwitch={(s, t) => choose(s, t)} previewPicker={previewPicker} />
    </div>
  );
}

interface ScopeProps {
  scope: string; legacy: boolean; previewId: string; scopeName: string; previewName: string; cover: string | null; select: (change: (scope: string) => void) => ReactNode;
  tab: 'editar' | 'ver'; onTab: (t: 'editar' | 'ver') => void; device: Device; onDevice: (d: Device) => void;
  pending: string | null; onPendingDone: () => void; onSwitch: (scope: string, target: string | null) => void;
  previewPicker: ReactNode;
}

function ScopeEditor({ scope, legacy, previewId, scopeName, previewName, cover, select, tab, onTab, device, onDevice, pending, onPendingDone, onSwitch, previewPicker }: ScopeProps) {
  const w = useWebDoc(scope, legacy);
  const { confirm, dialog } = useConfirm();
  const wide = useWide();
  const [other, setOther] = useState<{ scope: string; doc: WebBrand | WebEvent; published: boolean } | null>(null);
  const [previewReadError, setPreviewReadError] = useState(false);
  const [previewRetry, retryPreview] = useState(0);
  const [previewVersion, setPreviewVersion] = useState<PreviewVersion>('draft');
  const [busy, setBusy] = useState<'review' | 'publish' | 'discard' | 'restore' | null>(null);
  const [history, setHistory] = useState(false);
  const [review, setReview] = useState(false);
  const [view, setView] = useState<NodeId | null>(null);
  const [sheet, setSheet] = useState<NodeId | null>(null);
  const [focus, setFocus] = useState<{ target: string; n: number } | null>(null);
  const preview = useRef<PreviewApi>(null);
  const pane = useRef<HTMLDivElement>(null);
  const structure = useRef<HTMLDivElement>(null);
  const importFile = useRef<HTMLInputElement>(null);
  const sheetBox = useRef<HTMLDivElement>(null);
  const isBrand = scope === 'marca';
  const full = !wide && tab === 'ver';

  // La otra mitad de la vista previa: lo publicado (o lo de siempre) de la marca o de la fecha que se muestra.
  useEffect(() => {
    let alive = true;
    setPreviewReadError(false);
    const otherScope = isBrand ? previewId : 'marca';
    void webContent.get(otherScope).then((r) => {
      if (!alive) return;
      if (r.ok) setOther({ scope: otherScope, doc: isBrand ? sanitizeEvent(r.value.published, isLegacy(previewId)) : sanitizeBrand(r.value.published, SITE_BRAND), published: !!r.value.published });
      else setPreviewReadError(true);
    });
    return () => { alive = false; };
  }, [isBrand, previewId, previewRetry]);

  const ask = (title: string, text: string) => confirm({ title, text, ok: 'Quitar', danger: true });
  // Lo que se guarda y lo que ve la vista previa: siempre saneado (y el mismo objeto mientras no cambie nada).
  const saved = useMemo(() => (w.doc ? sanitizeFor(scope, w.doc, legacy) : null), [w.doc, scope, legacy]);
  const complementState = other?.scope === (isBrand ? previewId : 'marca') ? other : null;
  const complement = complementState?.doc ?? null;
  const marca = useMemo(() => (isBrand ? saved as WebBrand | null : complement as WebBrand | null) ?? SITE_BRAND, [isBrand, saved, complement]);
  const fecha = useMemo(() => (isBrand ? complement as WebEvent | null : saved as WebEvent | null) ?? sanitizeEvent(null, isLegacy(previewId)), [isBrand, saved, complement, previewId]);
  const version = previewVersion === 'published' && complement && w.loaded ? 'published' : 'draft';
  const changes = useMemo(() => (saved && w.loaded ? describeChanges(isBrand ? 'marca' : 'fecha', saved, w.loaded.published) : []), [saved, w.loaded, isBrand]);

  const switching = useRef(false);
  const switchScope = useCallback(async (next: string, target: string | null) => {
    if (next === scope || switching.current || busy) return;
    switching.current = true;
    if (!(await w.flush())) toast('Quedó una copia sin sincronizar en esta pestaña. Podés recuperarla al volver.', 'bad');
    onSwitch(next, target);
  }, [scope, busy, w.flush, onSwitch]);

  /** Ir a un ajuste: abre su sección (o la hoja, en el celular con la web a pantalla completa) y enfoca el campo. */
  const open = useCallback((target: string) => {
    const where = scopeOf(target);
    if (where === 'marca' && !isBrand) return void switchScope('marca', target);
    if (where === 'fecha' && isBrand) return void switchScope(previewId, target);
    const node = nodeOf(target);
    setPreviewVersion('draft');
    if (!node) { setView(null); setSheet(null); if (full) onTab('editar'); return; }
    if (full) setSheet(node);
    else { setView(node); if (!wide && tab !== 'editar') onTab('editar'); }
    setFocus((f) => ({ target, n: (f?.n ?? 0) + 1 }));
    preview.current?.focus(target === 'secciones' ? 'portada' : target);
  }, [isBrand, previewId, switchScope, full, wide, tab, onTab]);

  // Llegó de otro alcance ("Datos de la marca" desde una fecha): se abre apenas carga.
  useEffect(() => { if (pending && w.doc) { open(pending); onPendingDone(); } }, [pending, w.doc]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Enfocar el campo pedido (después de que se dibuje la sección) y resaltarlo un momento.
  useEffect(() => {
    if (!focus) return;
    let t2 = 0;
    const t = window.setTimeout(() => {
      const root = (sheet && full ? sheetBox.current : pane.current) ?? document;
      const el = root.querySelector<HTMLElement>(`[data-target="${CSS.escape(focus.target)}"]`);
      if (!el) { root.querySelector<HTMLElement>('.ew-detail-title')?.focus({ preventScroll: false }); return; }
      const group = el.closest('details');
      if (group) group.open = true;
      el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      const field = el.matches('input,textarea,select') ? el : el.querySelector<HTMLElement>('input:not([type=file]):not([type=hidden]):not([type=radio]), textarea, select');
      field?.focus({ preventScroll: true });
      el.classList.add('is-flash');
      t2 = window.setTimeout(() => el.classList.remove('is-flash'), 1400);
    }, 60);
    return () => { window.clearTimeout(t); window.clearTimeout(t2); };
  }, [focus]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Deshacer / rehacer con el teclado (también llega desde la vista previa).
  const undoRedo = useCallback((redo: boolean) => { if (redo) w.redo(); else w.undo(); }, [w.undo, w.redo]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') { e.preventDefault(); undoRedo(k === 'y' || e.shiftKey); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undoRedo]);

  /** Texto editado ahí mismo en la vista previa. */
  const onEdit = (target: string, value: string) => {
    const [head, field] = target.split('.');
    if (head === 'texts' && !isBrand && TEXT_FIELDS.some((f) => f.key === field)) {
      const max = TEXT_FIELDS.find((f) => f.key === field)!.max;
      w.update((d) => ({ ...(d as WebEvent), texts: { ...(d as WebEvent).texts, [field as keyof WebEventTexts]: value.slice(0, max) } }), target);
      open(target);
    } else if (head === 'marca' && isBrand && (field === 'ageNote' || field === 'instagram')) {
      w.update((d) => ({ ...(d as WebBrand), [field]: value.slice(0, 120) }), target);
    } else if (head === 'bloque' && !isBrand) {
      updateLayout((layout) => ({
        ...layout, sections: layout.sections.map((s) => ({ ...s, blocks: s.blocks.map((b) =>
          b.id === field && (b.kind === 'heading' || b.kind === 'text' || b.kind === 'notice')
            ? { ...b, text: value.slice(0, b.kind === 'heading' ? 120 : 500) } : b) })),
      }), `${target}.text`);
      open(target);
    } else open(target);
  };
  const replaceLayout = (composition: WebLayout) => w.update((d) => ({ ...(d as WebEvent), composition }));
  const updateLayout: UpdateLayout = (change, key) => w.update((d) => {
    const event = d as WebEvent;
    if (!event.composition) return event;
    const composition = change(event.composition);
    return composition === event.composition ? event : { ...event, composition };
  }, key);

  const scopeBlock = (status?: ReactNode, extra?: ReactNode) => (
    <div className="ew-scope">
      <div className="ew-scope-head"><label htmlFor="ew-scope" className="ew-scope-label">Qué editás</label>{status}</div>
      <div className="ew-scope-row">{select((next) => void switchScope(next, null))}{extra}</div>
    </div>
  );
  if (w.loadError) return <>{scopeBlock()}<div className="mt-4"><LoadError message={w.loadError} retry={() => void w.reload()} /></div></>;
  if (!w.doc || !w.loaded || !saved) return <>{scopeBlock()}<div className="mt-4"><SectionSkeleton /></div></>;

  async function readyToPublish() {
    if (!(await w.flush())) return false;
    return (await w.checkRemote()) === 'ok';
  }
  async function startPublish() {
    setBusy('review');
    const ready = await readyToPublish();
    setBusy(null);
    if (!ready) return toast('No se pudo verificar el borrador. Revisá el aviso del editor antes de publicar.', 'bad');
    setReview(true);
  }
  async function publish() {
    setBusy('publish');
    if (!(await readyToPublish())) {
      setReview(false); setBusy(null);
      return toast('El borrador necesita revisión antes de publicar.', 'bad');
    }
    const r = await webContent.publish(scope);
    setBusy(null);
    if (report(r, 'Publicado: la web ya muestra los cambios.', 'editor web')) { setReview(false); await w.reload(); }
  }

  async function discard() {
    const ok = await confirm({ title: '¿Descartar los cambios?', text: 'El borrador vuelve a lo que está publicado. Lo que cambiaste y no publicaste se pierde.', ok: 'Descartar', danger: true });
    if (!ok) return;
    setBusy('discard');
    if ((await w.checkRemote()) !== 'ok') { setBusy(null); return toast('El borrador necesita revisión antes de descartarlo.', 'bad'); }
    await w.cancelPending();
    const r = await webContent.discard(scope);
    if (report(r, 'Listo: volviste a lo publicado.', 'editor web')) await w.reload(true);
    w.resume();
    setBusy(null);
  }

  async function restore(v: WebVersion) {
    const ok = await confirm({
      title: 'Volver a esta versión',
      text: `La versión publicada el ${dateTime(v.at)} queda como borrador para que la revises${w.hasDraft ? ' (reemplaza el borrador de ahora)' : ''}. La web no cambia hasta que publiques.`,
      ok: 'Volver a esta',
    });
    if (!ok) return;
    setBusy('restore');
    if ((await w.checkRemote()) !== 'ok') { setBusy(null); return toast('El borrador necesita revisión antes de restaurar la versión.', 'bad'); }
    await w.cancelPending();
    const r = await webContent.restore(v.id);
    setBusy(null);
    if (!r.ok) { w.resume(); return void report(r, '', 'editor web'); }
    w.replaceSaved(r.value);
    w.resume();
    setHistory(false);
    toast('Quedó como borrador. Revisala en la vista previa y publicá.');
  }

  function exportBackup() {
    if (!saved) return;
    const url = URL.createObjectURL(new Blob([encodeWebBackup(scope, saved)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `mala-costumbre-${isBrand ? 'marca' : 'fecha'}-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importBackup(file: File) {
    if (file.size > MAX_BACKUP_BYTES) return toast('El respaldo supera 1 MB.', 'bad');
    try {
      const decoded = readWebBackup(scope, await file.text());
      if (!decoded.ok) return toast(decoded.error, 'bad');
      const next = sanitizeFor(scope, decoded.doc, legacy);
      if (!documentFits(next)) return toast('El respaldo tiene demasiado contenido para una sola página.', 'bad');
      const ok = await confirm({ title: '¿Importar este respaldo?', text: `Va a reemplazar el borrador de ${scopeName}. Podés deshacer el cambio antes de publicar. Las imágenes conservan sus enlaces.`, ok: 'Importar borrador' });
      if (ok) { w.update(() => next); setPreviewVersion('draft'); toast('Respaldo importado al borrador.'); }
    } catch { toast('No se pudo leer el archivo.', 'bad'); }
  }

  const menu = [
    { key: 'historial', label: 'Historial', icon: 'history' as const, hint: w.loaded.versions.length ? `${w.loaded.versions.length} ${w.loaded.versions.length === 1 ? 'versión publicada' : 'versiones publicadas'}` : 'Todavía no se publicó nada', onSelect: () => setHistory(true) },
    { key: 'exportar', label: 'Exportar respaldo', icon: 'download' as const, hint: 'Descargar este borrador como JSON', onSelect: exportBackup },
    { key: 'importar', label: 'Importar respaldo', icon: 'swap' as const, hint: 'Cargar un JSON de marca o fecha', disabled: !!busy || !!w.conflict, onSelect: () => importFile.current?.click() },
    { key: 'descartar', label: 'Descartar cambios', icon: 'undo' as const, hint: 'Volver a lo publicado', danger: true, disabled: (!w.hasDraft && !changes.length) || busy !== null || !!w.conflict, onSelect: () => void discard() },
  ];
  const canPublish = w.hasDraft || changes.length > 0 || w.save === 'pending' || w.save === 'saving';
  const undoBtns = (
    <div className="ew-undo" role="group" aria-label="Deshacer y rehacer">
      <button type="button" className="ew-tool" aria-label="Deshacer" title="Deshacer (Ctrl+Z)" disabled={!w.canUndo} onClick={() => w.undo()}><Icon name="undo" size={19} /></button>
      <button type="button" className="ew-tool" aria-label="Rehacer" title="Rehacer (Ctrl+Shift+Z)" disabled={!w.canRedo} onClick={() => w.redo()}><Icon name="redo" size={19} /></button>
    </div>
  );
  const publishBtn = <Button variant="primary" onClick={() => void startPublish()} loading={busy === 'publish' || busy === 'review'} disabled={!canPublish || !!w.conflict || !!busy || w.save === 'oversize'}>Publicar</Button>;
  const status = w.conflict ? <span className="ew-status" data-tone="warn" role="status"><i aria-hidden />Hay cambios de otra sesión</span> : <SaveStatus save={w.save} count={changes.length} error={w.saveError} retry={() => void w.flush()} />;

  const detail = (node: NodeId, inSheet = false) => (
    <NodeDetail node={node} inSheet={inSheet} onBack={() => {
      if (inSheet) { setSheet(null); return; }
      const target = focus?.target;
      setView(null);
      requestAnimationFrame(() => {
        const from = target ? structure.current?.querySelector<HTMLElement>(`[data-layout-select="${CSS.escape(target)}"]`) : null;
        (from ?? structure.current?.querySelector<HTMLElement>(`[data-node="${node}"]`))?.focus();
      });
    }}
      onExpand={inSheet ? () => { setSheet(null); setView(node); onTab('editar'); } : undefined}
      visible={isBrand ? undefined : node === 'generos' ? fecha.marquee : fecha.composition?.enabled ? undefined : fecha.sections.find((s) => s.id === node)?.on}
      onVisible={(on) => w.update((d) => node === 'generos' ? { ...(d as WebEvent), marquee: on } : { ...(d as WebEvent), sections: (d as WebEvent).sections.map((s) => (s.id === node ? { ...s, on } : s)) })}
      fixed={node === 'portada' || node === 'entradas'}>
      {!isBrand && node === 'lienzo'
        ? <LayoutInspector layout={(w.doc as WebEvent).composition} selection={focus?.target} device={device} onDevice={onDevice}
            update={updateLayout} replace={replaceLayout} open={open} ask={ask} animate={(t) => preview.current?.animate(t)} />
        : isBrand
        ? <BrandNode node={node} brand={w.doc as WebBrand} update={(fn, key) => w.update((d) => fn(d as WebBrand), key)} ask={ask} />
        : <EventNode node={node} ev={w.doc as WebEvent} brand={marca} cover={cover} ask={ask} go={open}
            openArtist={focus && focus.target.startsWith('lineup.') ? { id: focus.target.slice(7), n: focus.n } : null}
            update={(fn, key) => w.update((d) => fn(d as WebEvent), key)} />}
    </NodeDetail>
  );

  // En el celular la vista previa vive fuera del contenido del panel (que se anima con transform): así "pantalla completa"
  // cubre de verdad la cabecera y la barra de abajo.
  const viewPane = (
            <div id="ew-pane-ver" role="tabpanel" aria-labelledby="ew-tab-ver" className="ew-pane ew-pane-view" data-portal={!wide || undefined} data-full={full || undefined} data-sheet={(full && sheet) || undefined}>
              {full && (
                <div className="ew-full-bar">
                  <span className="ew-full-status">{status}</span>
                  {undoBtns}
                  {publishBtn}
                </div>
              )}
              {previewPicker}
              {previewReadError && <p className="ew-notice" role="status"><span>No pudimos leer el contenido publicado para comparar.</span><button type="button" className="ew-link" onClick={() => retryPreview((n) => n + 1)}>Reintentar</button></p>}
              <Preview ref={preview} eventId={previewId}
                marca={version === 'draft' ? marca : isBrand ? (w.loaded.hasPublished ? w.loaded.published as WebBrand : null) : complementState?.published ? marca : null}
                fecha={version === 'draft' ? (!isBrand || complementState?.published ? fecha : null) : !isBrand ? (w.loaded.hasPublished ? w.loaded.published as WebEvent : null) : complementState?.published ? fecha : null}
                device={full && !fecha.composition?.enabled ? 'phone' : device} fitHeight={wide || full}
                version={version} canCompare={!!complement} onVersion={(next) => { setPreviewVersion(next); setSheet(null); }}
                onSelect={open} onEdit={onEdit} onUndo={undoRedo}
                onGeometry={(change) => { if (!isBrand) updateLayout((layout) => changeCanvasBlock(layout, change)); }} />
              {full && sheet && <div ref={sheetBox} className="ew-sheet" role="dialog" aria-label={`Ajustes: ${NODES[sheet].label}`}>{detail(sheet, true)}</div>}
              {full && !sheet && <button type="button" className="ew-fab" onClick={() => onTab('editar')}><Icon name="edit" size={18} />Volver a editar</button>}
            </div>
  );

  return (
    <>
      <input ref={importFile} type="file" accept=".json,application/json" hidden onChange={(e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (file) void importBackup(file);
      }} />
      <div className="ew-toolbar">
        {/* En el celular el "⋯" va al lado de "Qué editás" (abajo no entra); en la compu, con las acciones. */}
        {scopeBlock(status, <span className="ew-menu-narrow"><Menu label="Más opciones del editor" items={menu} /></span>)}
        <div className="ew-toolbar-actions">
          {undoBtns}
          {/* Celular: Editar / Ver al lado de Publicar, siempre a mano. */}
          <div className="ew-tabs" role="tablist" aria-label="Editor">
            {(['editar', 'ver'] as const).map((t) => (
              <button key={t} type="button" role="tab" id={`ew-tab-${t}`} aria-selected={tab === t} aria-controls={`ew-pane-${t}`} className="ew-tab" onClick={() => onTab(t)}>
                {t === 'editar' ? 'Editar' : 'Ver'}
              </button>
            ))}
          </div>
          <span className="ew-device-slot"><DeviceSwitch device={device} onDevice={onDevice} /></span>
          <span className="ew-menu-wide"><Menu label="Más opciones del editor" items={menu} /></span>
          {publishBtn}
        </div>
      </div>

      <Notices w={w} onKeepMine={async () => {
        if (await confirm({ title: '¿Conservar tu borrador?', text: 'Tu borrador reemplazará el que está guardado. La versión publicada seguirá disponible en el historial.', ok: 'Conservar el mío' })) w.keepMine();
      }} onUseRemote={async () => {
        if (await confirm({ title: '¿Cargar los cambios del servidor?', text: 'El borrador de esta pestaña se reemplaza por el que está guardado.', ok: 'Cargar borrador' })) await w.reload(true);
      }} />
      <div className="ew-layout" data-tab={tab} data-detail={!!view || undefined}>
        <div id="ew-pane-editar" role="tabpanel" aria-labelledby="ew-tab-editar" className="ew-pane ew-pane-edit" ref={structure}>
          <SettingSearch onPick={open} />
          <OutlineSelection value={view}>
            {isBrand
              ? <BrandOutline brand={w.doc as WebBrand} open={open} eventName={previewName} goEvent={() => void switchScope(previewId, 'portada')} />
              : <EventOutline ev={w.doc as WebEvent} brand={marca} theme={effectiveTheme(marca, w.doc as WebEvent)} ownStyle={!!(w.doc as WebEvent).theme}
                  update={(fn, key) => w.update((d) => fn(d as WebEvent), key)} open={open} selected={view === 'lienzo' || sheet === 'lienzo' ? focus?.target : undefined} />}
          </OutlineSelection>
        </div>
        {wide ? viewPane : createPortal(viewPane, document.body)}
        {view && <div className="ew-pane ew-inspector" ref={pane} aria-label="Ajustes de la selección"
          onFocus={(e) => { const t = (e.target as Element).closest('[data-target]')?.getAttribute('data-target'); if (t) preview.current?.focus(t); }}>
          {detail(view)}
        </div>}
      </div>

      <ChangesSheet open={review} onClose={() => setReview(false)} changes={changes} parts={changedParts(isBrand ? 'marca' : 'fecha', saved, w.loaded.published)}
        scopeName={scopeName} busy={busy === 'publish'} warnings={publicationWarnings(marca, fecha, isBrand ? 'marca' : 'fecha')}
        onPublish={() => void publish()} onGo={(t) => { setReview(false); open(t); }} />
      <HistoryModal open={history} onClose={() => setHistory(false)} versions={w.loaded.versions} onRestore={(v) => void restore(v)} />
      {dialog}
    </>
  );
}

/** Pantalla de ajustes de una parte: "← Volver", el nombre y, si se puede, el ojo para mostrarla u ocultarla. */
function NodeDetail({ node, inSheet, onBack, onExpand, visible, onVisible, fixed, children }: {
  node: NodeId; inSheet: boolean; onBack: () => void; onExpand?: () => void; visible?: boolean; onVisible: (on: boolean) => void; fixed: boolean; children: ReactNode;
}) {
  return (
    <section className="ew-detail" aria-labelledby={`ew-detail-${node}`}>
      <div className="ew-detail-head">
        <button type="button" className="ew-back" onClick={onBack} aria-label={inSheet ? 'Cerrar los ajustes' : 'Volver al esquema de la página'}>
          <Icon name={inSheet ? 'close' : 'back'} size={18} />{!inSheet && 'Volver'}
        </button>
        <h2 id={`ew-detail-${node}`} className="ew-detail-title" tabIndex={-1}><Icon name={NODES[node].icon} size={19} className="text-chrome" />{NODES[node].label}</h2>
        {visible !== undefined && !fixed && (
          <button type="button" className="ew-eye ew-eye-text" aria-pressed={visible} onClick={() => onVisible(!visible)}>
            <Icon name={visible ? 'eye' : 'eyeOff'} size={18} />{visible ? 'Se ve' : 'Oculta'}
          </button>
        )}
        {onExpand && <button type="button" className="ew-link ew-link-sm" onClick={onExpand}>Ver todo</button>}
      </div>
      {visible === false && !fixed && <p className="ew-note"><Icon name="eyeOff" size={16} />Esta sección está oculta: lo que cambies se guarda, pero no se ve en la web hasta que la muestres.</p>}
      <div className="ew-detail-body">{children}</div>
    </section>
  );
}

/** "Buscar ajuste": escribí "instagram", "frase", "colores"… y te lleva al campo. */
function SettingSearch({ onPick }: { onPick: (target: string) => void }) {
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const results = searchSettings(q);
  const pick = (t: string) => { setQ(''); onPick(t); };
  const onKey = (event: ReactKeyboardEvent, index: number) => {
    if (event.key === 'Escape') { event.preventDefault(); setQ(''); input.current?.focus(); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const options = list.current?.querySelectorAll<HTMLButtonElement>('button');
    if (!options?.length) return;
    event.preventDefault();
    if (index < 0) { options[event.key === 'ArrowDown' ? 0 : options.length - 1]?.focus(); return; }
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    if (next < 0 || next >= options.length) input.current?.focus();
    else options[next]?.focus();
  };
  return (
    <div className="ew-search" role="search">
      <label htmlFor="ew-search" className="sr-only">Buscar ajuste</label>
      <span className="ew-search-box">
        <Icon name="search" size={18} />
        <input ref={input} id="ew-search" className="input" type="search" placeholder="Buscar ajuste (frase, colores, instagram…)" value={q} autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { e.preventDefault(); pick(results[0].target); } else onKey(e, -1); }} />
      </span>
      {q.trim() && (
        <ul ref={list} className="ew-search-results" aria-label="Ajustes encontrados">
          {results.length
            ? results.map((r, index) => (
                <li key={r.target}><button type="button" onKeyDown={(e) => onKey(e, index)} onClick={() => pick(r.target)}><span className="font-semibold text-ink">{r.label}</span><span className="text-[13px] text-muted">{r.where}</span></button></li>
              ))
            : <li className="ew-hint px-3 py-2">No hay ajustes con "{q.trim()}". Probá con otra palabra.</li>}
        </ul>
      )}
    </div>
  );
}

/** Avisos de arriba: algo recuperado sin guardar, o alguien publicó mientras editabas. */
function Notices({ w, onUseRemote, onKeepMine }: { w: ReturnType<typeof useWebDoc>; onUseRemote: () => void; onKeepMine: () => void }) {
  return <>
    {w.recovered && (
      <div className="ew-notice" role="status">
        <Icon name="check" size={18} />
        <p className="flex-1">Recuperamos cambios que no se habían guardado en esta pestaña.</p>
        <button type="button" className="ew-link" onClick={w.dismissRecovered}>Entendido</button>
      </div>
    )}
    {w.conflict && (
      <div className="ew-notice" data-tone="warn" role="alert">
        <Icon name="alert" size={18} />
        <p className="flex-1">{w.conflict.kind === 'published'
          ? <>La versión publicada cambió{w.conflict.at ? ` (${dateTime(w.conflict.at)})` : ''}. Pausamos el guardado hasta que elijas qué conservar.</>
          : <>El borrador cambió en otra sesión. Pausamos el guardado hasta que elijas qué conservar.</>}</p>
        <span className="flex flex-wrap gap-3">
          <button type="button" className="ew-link" onClick={onUseRemote}>Cargar lo guardado</button>
          <button type="button" className="ew-link" onClick={onKeepMine}>Guardar mi borrador</button>
        </span>
      </div>
    )}
  </>;
}

function SaveStatus({ save, count, error, retry }: { save: SaveState; count: number; error: string | null; retry: () => void }) {
  if (save === 'oversize') return <span className="ew-status" data-tone="bad" role="status"><i aria-hidden />La página supera el tamaño máximo. Quitá contenido para guardar.</span>;
  if (save === 'error') {
    return <span className="ew-status" data-tone="bad" role="status">
      <i aria-hidden />Sin guardar: se reintenta solo<button type="button" className="ew-link" onClick={retry} title={error ?? undefined}>Reintentar</button>
    </span>;
  }
  const [tone, text] = save === 'pending' || save === 'saving' ? ['busy', 'Guardando…'] as const
    : count ? ['warn', `Cambios sin publicar: ${count}`] as const
    : ['ok', 'Igual que la web'] as const;
  return <span className="ew-status" data-tone={tone} role="status" aria-live="polite">{tone === 'busy' ? <LoadingGlyph className="loading-glyph-button" /> : <i aria-hidden />}{text}</span>;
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
