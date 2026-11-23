import { useCallback, useEffect, useRef, useState } from 'react';
import { webContent, type WebScope, type WebVersion } from '@/lib/data/supabase/webContent';
import { sanitizeBrand, sanitizeEvent, type WebBrand, type WebEvent } from '@/lib/domain/webContent';
import { canRedo, canUndo, historyOf, record, redo as redoH, undo as undoH, type History } from './history';

/** Lo que se edita en un alcance: la marca o una fecha. */
export type WebDoc = WebBrand | WebEvent;
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export const SAVE_DELAY = 1000;
/** Reintentos solos cuando no se pudo guardar (sin red): cada vez un poco más espaciados, hasta 30 s. */
const RETRY = [3000, 6000, 12000, 30000];
const LOCAL = 'mc-editor-web-borrador:';

/** Saneado según el alcance: lo que se guarda y lo que ve la vista previa. */
export function sanitizeFor(scope: WebScope, value: unknown, legacy: boolean): WebDoc {
  return scope === 'marca' ? sanitizeBrand(value) : sanitizeEvent(value, legacy);
}

interface Loaded {
  /** Lo publicado, saneado (o los valores por defecto si nunca se publicó). */
  published: WebDoc;
  hasPublished: boolean;
  publishedAt: string | null;
  draftAt: string | null;
  versions: WebVersion[];
}

/** Otra persona publicó (o cambió el borrador) mientras se editaba. */
export interface Conflict { kind: 'published' | 'draft'; at: string | null }

/** Copia local del borrador que todavía no llegó a la base (se corta la red, se cierra la pestaña). */
const local = {
  read(scope: string): { doc: unknown; at: number } | null {
    try { return JSON.parse(sessionStorage.getItem(LOCAL + scope) || 'null'); } catch { return null; }
  },
  write(scope: string, doc: unknown) { try { sessionStorage.setItem(LOCAL + scope, JSON.stringify({ doc, at: Date.now() })); } catch { /* sin almacenamiento */ } },
  clear(scope: string) { try { sessionStorage.removeItem(LOCAL + scope); } catch { /* sin almacenamiento */ } },
};

/**
 * Borrador de un alcance con guardado automático, deshacer/rehacer y a prueba de cortes.
 * - Arranca del borrador; si no hay, de lo publicado; si tampoco, de los valores por defecto.
 *   Si en esta pestaña quedó algo sin guardar (se cortó la red), arranca de eso y lo vuelve a guardar.
 * - Cada cambio se guarda solo a ~1 s (`webContent.save`), siempre saneado, y queda una copia en `sessionStorage`
 *   hasta que la base lo confirma. Si falla, reintenta solo (y al volver la conexión).
 * - Deshacer / rehacer: historial en memoria de la sesión (`history.ts`). `update(fn, key)`: con la misma `key`
 *   (un campo), tipear seguido es un solo paso.
 * - Al volver a la pestaña (y antes de publicar) se fija si otra persona publicó o cambió el borrador.
 */
export function useWebDoc(scope: WebScope, legacy: boolean) {
  const [hist, setHist] = useState<History<WebDoc> | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [save, setSave] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [recovered, setRecovered] = useState(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const histRef = useRef<History<WebDoc> | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<boolean> | null>(null);
  const alive = useRef(true);
  const tries = useRef(0);
  const known = useRef<{ publishedAt: string | null; draftAt: string | null; savedSince: boolean }>({ publishedAt: null, draftAt: null, savedSince: false });

  const doc = hist?.present ?? null;
  const setH = (h: History<WebDoc>) => { histRef.current = h; setHist(h); };

  const load = useCallback(async () => {
    setLoadError(null);
    const r = await webContent.get(scope);
    if (!alive.current) return;
    if (!r.ok) { setLoadError(r.error); return; }
    const s = r.value;
    const published = sanitizeFor(scope, s.published, legacy);
    setLoaded({ published, hasPublished: !!s.published, publishedAt: s.publishedAt, draftAt: s.draftAt, versions: s.versions });
    known.current = { publishedAt: s.publishedAt, draftAt: s.draftAt, savedSince: false };
    setConflict(null);
    // Algo que quedó sin guardar en esta pestaña (más nuevo que el borrador de la base): se recupera y se guarda.
    const kept = local.read(scope);
    const keptOk = kept && (!s.draftAt || kept.at > new Date(s.draftAt).getTime());
    const start = sanitizeFor(scope, keptOk ? kept.doc : s.draft ?? s.published, legacy);
    setH(historyOf(start));
    setHasDraft(!!s.draft);
    if (keptOk) { dirty.current = true; setRecovered(true); setSave('pending'); schedule(); }
    else { dirty.current = false; local.clear(scope); setSave('idle'); }
  }, [scope, legacy]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      // Cambió de alcance o salió de la sección con algo sin guardar: se guarda igual (y queda la copia local).
      if (dirty.current && histRef.current) void webContent.save(scope, sanitizeFor(scope, histRef.current.present, legacy)).then((r) => { if (r.ok) local.clear(scope); });
    };
  }, [load, scope, legacy]);

  /** Guarda lo que haya pendiente. Devuelve false si falló. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (inflight.current) await inflight.current;
    if (!dirty.current || !histRef.current) return true;
    dirty.current = false;
    setSave('saving');
    const run = webContent.save(scope, sanitizeFor(scope, histRef.current.present, legacy)).then((r) => {
      if (!alive.current) return r.ok;
      if (r.ok) {
        tries.current = 0;
        known.current.savedSince = true;
        setHasDraft(true);
        setSaveError(null);
        // Si mientras guardaba se cambió algo más, queda pendiente para la próxima vuelta.
        setSave(dirty.current ? 'pending' : 'saved');
        if (!dirty.current) local.clear(scope);
      } else {
        dirty.current = true;
        setSave('error');
        setSaveError(r.error);
      }
      return r.ok;
    });
    inflight.current = run;
    const ok = await run;
    inflight.current = null;
    if (!alive.current) return ok;
    if (ok && dirty.current) schedule();
    // Sin red: reintenta solo, cada vez más espaciado.
    if (!ok) { const wait = RETRY[Math.min(tries.current, RETRY.length - 1)]; tries.current++; schedule(wait); }
    return ok;
  }, [scope, legacy]);  // eslint-disable-line react-hooks/exhaustive-deps

  function schedule(wait = SAVE_DELAY) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void flush(); }, wait);
  }

  const changed = (h: History<WebDoc>) => {
    setH(h);
    dirty.current = true;
    local.write(scope, h.present);
    setSave('pending');
    schedule();
  };

  /** Cambia el borrador (y programa el guardado). `key`: el campo, para que tipear seguido sea un solo paso al deshacer. */
  const update = useCallback((fn: (d: WebDoc) => WebDoc, key?: string) => {
    const h = histRef.current;
    if (!h) return;
    const next = fn(h.present);
    if (next === h.present) return;
    changed(record(h, next, key ?? null));
  }, [flush]);  // eslint-disable-line react-hooks/exhaustive-deps

  const undo = useCallback(() => { const h = histRef.current; if (h && canUndo(h)) changed(undoH(h)); }, [flush]);  // eslint-disable-line react-hooks/exhaustive-deps
  const redo = useCallback(() => { const h = histRef.current; if (h && canRedo(h)) changed(redoH(h)); }, [flush]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Volvió la conexión: se guarda enseguida. Con algo sin guardar, el navegador avisa antes de cerrar la pestaña.
  useEffect(() => {
    const online = () => { if (dirty.current) void flush(); };
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('online', online);
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('online', online); window.removeEventListener('beforeunload', warn); };
  }, [flush]);

  /** ¿Otra persona publicó o cambió el borrador desde que se abrió? (se llama al volver a la pestaña y antes de publicar). */
  const checkRemote = useCallback(async (): Promise<Conflict | null> => {
    const r = await webContent.get(scope);
    if (!r.ok || !alive.current) return null;
    const k = known.current;
    let c: Conflict | null = null;
    if (r.value.publishedAt !== k.publishedAt) c = { kind: 'published', at: r.value.publishedAt };
    else if (!k.savedSince && r.value.draftAt !== k.draftAt) c = { kind: 'draft', at: r.value.draftAt };
    // Lo que guardó esta pestaña cambia la fecha del borrador: se toma como conocida.
    if (k.savedSince && !c) known.current = { ...k, draftAt: r.value.draftAt, savedSince: false };
    setConflict(c);
    return c;
  }, [scope]);
  useEffect(() => {
    const vis = () => { if (document.visibilityState === 'visible' && !dirty.current) void checkRemote(); };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [checkRemote]);
  /** Seguir con lo propio: lo de la otra persona queda como conocido (el próximo publicar pisa). */
  const keepMine = useCallback(() => {
    if (conflict?.kind === 'published') known.current.publishedAt = conflict.at;
    if (conflict?.kind === 'draft') known.current.draftAt = conflict.at;
    setConflict(null);
  }, [conflict]);

  /** Un contenido que ya está guardado en la base como borrador (volver a una versión). */
  const replaceSaved = useCallback((content: unknown) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const next = sanitizeFor(scope, content, legacy);
    const h = histRef.current;
    setH(h ? record(h, next) : historyOf(next));
    dirty.current = false;
    local.clear(scope);
    setHasDraft(true);
    setSave('saved');
  }, [scope, legacy]);

  /** Antes de descartar: lo pendiente ya no se guarda (y se espera lo que estaba en camino). */
  const cancelPending = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    dirty.current = false;
    if (inflight.current) await inflight.current;
    dirty.current = false;
    local.clear(scope);
  }, [scope]);

  return {
    doc, loaded, loadError, hasDraft, save, saveError, update, flush, reload: load, replaceSaved, cancelPending,
    undo, redo, canUndo: !!hist && canUndo(hist), canRedo: !!hist && canRedo(hist),
    recovered, dismissRecovered: () => setRecovered(false), conflict, checkRemote, keepMine,
  };
}
