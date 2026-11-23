import { useCallback, useEffect, useRef, useState } from 'react';
import { webContent, type WebScope, type WebVersion } from '@/lib/data/supabase/webContent';
import { sanitizeBrand, sanitizeEvent, type WebBrand, type WebEvent } from '@/lib/domain/webContent';

/** Lo que se edita en un alcance: la marca o una fecha. */
export type WebDoc = WebBrand | WebEvent;
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export const SAVE_DELAY = 1000;

/** Saneado según el alcance: lo que se guarda y lo que ve la vista previa. */
export function sanitizeFor(scope: WebScope, value: unknown, legacy: boolean): WebDoc {
  return scope === 'marca' ? sanitizeBrand(value) : sanitizeEvent(value, legacy);
}

interface Loaded {
  /** Lo publicado, saneado (o los valores por defecto si nunca se publicó). */
  published: WebDoc;
  hasPublished: boolean;
  publishedAt: string | null;
  versions: WebVersion[];
}

/**
 * Borrador de un alcance con guardado automático.
 * - Arranca del borrador; si no hay, de lo publicado; si tampoco, de los valores por defecto.
 * - Cada cambio se guarda solo a ~1 s (`webContent.save`) y siempre saneado.
 * - Lo que se edita puede tener cosas a medio cargar (un artista sin nombre): eso no se pierde mientras se escribe,
 *   pero no se guarda hasta que tenga lo mínimo (el saneado lo saca).
 */
export function useWebDoc(scope: WebScope, legacy: boolean) {
  const [doc, setDoc] = useState<WebDoc | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [save, setSave] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const docRef = useRef<WebDoc | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<boolean> | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setLoadError(null);
    const r = await webContent.get(scope);
    if (!alive.current) return;
    if (!r.ok) { setLoadError(r.error); return; }
    const s = r.value;
    const published = sanitizeFor(scope, s.published, legacy);
    setLoaded({ published, hasPublished: !!s.published, publishedAt: s.publishedAt, versions: s.versions });
    const start = sanitizeFor(scope, s.draft ?? s.published, legacy);
    docRef.current = start;
    dirty.current = false;
    setDoc(start);
    setHasDraft(!!s.draft);
    setSave('idle');
  }, [scope, legacy]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      // Cambió de alcance o salió de la sección con algo sin guardar: se guarda igual.
      if (dirty.current && docRef.current) void webContent.save(scope, sanitizeFor(scope, docRef.current, legacy));
    };
  }, [load, scope, legacy]);

  /** Guarda lo que haya pendiente. Devuelve false si falló. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (inflight.current) await inflight.current;
    if (!dirty.current || !docRef.current) return true;
    dirty.current = false;
    setSave('saving');
    const run = webContent.save(scope, sanitizeFor(scope, docRef.current, legacy)).then((r) => {
      if (!alive.current) return r.ok;
      if (r.ok) {
        setHasDraft(true);
        setSaveError(null);
        // Si mientras guardaba se cambió algo más, queda pendiente para la próxima vuelta.
        setSave(dirty.current ? 'pending' : 'saved');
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
    if (ok && dirty.current && alive.current) schedule();
    return ok;
  }, [scope, legacy]);  // eslint-disable-line react-hooks/exhaustive-deps

  function schedule() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void flush(); }, SAVE_DELAY);
  }

  /** Cambia el borrador (y programa el guardado). */
  const update = useCallback((fn: (d: WebDoc) => WebDoc) => {
    const prev = docRef.current;
    if (!prev) return;
    const next = fn(prev);
    if (next === prev) return;
    docRef.current = next;
    dirty.current = true;
    setDoc(next);
    setSave('pending');
    schedule();
  }, [flush]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Con algo sin guardar, el navegador avisa antes de cerrar la pestaña.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  /** Un contenido que ya está guardado en la base como borrador (volver a una versión). */
  const replaceSaved = useCallback((content: unknown) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const next = sanitizeFor(scope, content, legacy);
    docRef.current = next;
    dirty.current = false;
    setDoc(next);
    setHasDraft(true);
    setSave('saved');
  }, [scope, legacy]);

  /** Antes de descartar: lo pendiente ya no se guarda (y se espera lo que estaba en camino). */
  const cancelPending = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    dirty.current = false;
    if (inflight.current) await inflight.current;
    dirty.current = false;
  }, []);

  return { doc, loaded, loadError, hasDraft, save, saveError, update, flush, reload: load, replaceSaved, cancelPending };
}
