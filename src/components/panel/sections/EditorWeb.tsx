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
import { useEffect, useState } from 'react';
import { activeEventId } from '@/config/supabase';
import { events, isPast, shortDate, type MyEvent } from '@/lib/data/supabase/events';
import { type Device } from './editorweb/Preview';
import { LoadError, PageHeader, SectionSkeleton } from './shared';
import entradasCss from '@/styles/entradas.css?url';
import editorCss from '@/styles/editorweb.css?url';
import { useStylesheet } from '@/lib/hooks/useStylesheet';
import { ScopeEditor } from './editorweb/ScopeEditor';

const SCOPE_KEY = 'mc-editor-web-alcance';
const eventLabel = (e: MyEvent) => `${shortDate(e.date)} · ${e.name}${e.venue ? ` en ${e.venue}` : ''}`;

function savedScope(): string | null {
  try { return localStorage.getItem(SCOPE_KEY); } catch { return null; }
}


export default function EditorWebPage() {
  // Las dos hojas se piden a la vez (el editor usa también los menús de Precios y entradas).
  const editor = useStylesheet(editorCss);
  const entradas = useStylesheet(entradasCss);
  return editor && entradas ? <EditorWeb /> : <SectionSkeleton label="Abriendo el editor…" />;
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
  const previewId = scope !== 'marca' ? scope : (sorted.find((e) => e.id === brandPreview) ?? sorted.find((e) => e.id === activeEventId) ?? sorted[0])?.id ?? activeEventId;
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
      <ScopeEditor key={scope} scope={scope} previewId={previewId} scopeName={scopeName}
        previewName={previewEvent ? shortDate(previewEvent.date) : 'la fecha'} cover={previewEvent?.cover ?? null}
        select={select} tab={tab} onTab={setTab} device={device} onDevice={setDevice}
        pending={pending} onPendingDone={() => setPending(null)} onSwitch={(s, t) => choose(s, t)} previewPicker={previewPicker} />
    </div>
  );
}
