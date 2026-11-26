import { useCallback, useEffect, useRef, useState } from 'react';
import { webContent, type WebEditorState, type WebScope, type WebVersion } from '@/lib/data/supabase/webContent';
import { sanitizeBrand, sanitizeEvent, SITE_BRAND, type WebBrand, type WebEvent } from '@/lib/domain/webContent';
import { canRedo, canUndo, historyOf, record, redo as redoH, undo as undoH, type History } from './history';
import { documentFits } from './backup';
import { SITE_CACHE_SCOPE } from '@/config/siteIdentity';

/** Lo que se edita en un alcance: la marca o una fecha. */
export type WebDoc = WebBrand | WebEvent;
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'oversize';

export const SAVE_DELAY = 1000;
/** Reintentos solos cuando no se pudo guardar (sin red): cada vez un poco más espaciados, hasta 30 s. */
const RETRY = [3000, 6000, 12000, 30000];
const LOCAL = `${SITE_CACHE_SCOPE}mc-editor-web-borrador:`;

/** Saneado según el alcance: lo que se guarda y lo que ve la vista previa. */
export function sanitizeFor(scope: WebScope, value: unknown, legacy: boolean): WebDoc {
  return scope === 'marca' ? sanitizeBrand(value, SITE_BRAND) : sanitizeEvent(value, legacy);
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
type Revision = Pick<WebEditorState, 'draftAt' | 'publishedAt'>;
const revision = ({ draftAt, publishedAt }: Revision): Revision => ({ draftAt, publishedAt });
export function revisionConflict(base: Revision, next: Revision): Conflict | null {
  if (base.publishedAt !== next.publishedAt) return { kind: 'published', at: next.publishedAt };
  if (base.draftAt !== next.draftAt) return { kind: 'draft', at: next.draftAt };
  return null;
}

type Recovery = { doc: unknown; at: number; base?: Revision };

/** Copia local del borrador que todavía no llegó a la base (se corta la red, se cierra la pestaña). */
const local = {
  read(scope: string): Recovery | null {
    try { return JSON.parse(sessionStorage.getItem(LOCAL + scope) || 'null'); } catch { return null; }
  },
  write(scope: string, doc: unknown, base: Revision) { try { sessionStorage.setItem(LOCAL + scope, JSON.stringify({ doc, at: Date.now(), base })); } catch { /* sin almacenamiento */ } },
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
  const known = useRef<Revision>({ publishedAt: null, draftAt: null });
  const sent = useRef<WebDoc | null>(null);
  const conflictRef = useRef<Conflict | null>(null);
  const remoteConflict = useRef<WebEditorState | null>(null);
  const cancelled = useRef(false);

  const doc = hist?.present ?? null;
  const setH = (h: History<WebDoc>) => { histRef.current = h; setHist(h); };

  const load = useCallback(async (discardLocal = false) => {
    setLoadError(null);
    const r = await webContent.get(scope);
    if (!alive.current) return;
    if (!r.ok) { setLoadError(r.error); return; }
    const s = r.value;
    const published = sanitizeFor(scope, s.published, legacy);
    setLoaded({ published, hasPublished: !!s.published, publishedAt: s.publishedAt, draftAt: s.draftAt, versions: s.versions });
    known.current = revision(s);
    sent.current = null;
    conflictRef.current = null;
    remoteConflict.current = null;
    setConflict(null);
    // Algo que quedó sin guardar en esta pestaña (más nuevo que el borrador de la base): se recupera y se guarda.
    const kept = discardLocal ? null : local.read(scope);
    const remote = sanitizeFor(scope, s.draft ?? s.published, legacy);
    const recoveredDoc = kept ? sanitizeFor(scope, kept.doc, legacy) : null;
    const start = recoveredDoc ?? remote;
    const keptOk = !!kept && JSON.stringify(recoveredDoc) !== JSON.stringify(remote);
    setH(historyOf(start));
    setHasDraft(!!s.draft);
    setRecovered(keptOk);
    dirty.current = keptOk;
    if (keptOk) {
      const c = kept?.base ? revisionConflict(kept.base, s) : s.draftAt ? { kind: 'draft' as const, at: s.draftAt } : null;
      if (c) { conflictRef.current = c; remoteConflict.current = s; setConflict(c); setSave('idle'); }
      else { setSave('pending'); schedule(); }
    } else { local.clear(scope); setSaveError(null); setSave('idle'); }
  }, [scope, legacy]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      // La copia de esta pestaña se mantiene. Salir nunca dispara una escritura por fuera del control de versiones.
    };
  }, [load, scope, legacy]);

  const inspectRemote = useCallback(async (): Promise<'ok' | 'error' | 'conflict'> => {
    const r = await webContent.get(scope);
    if (!r.ok || !alive.current) return 'error';
    const current = r.value;
    // El RPC de guardado no devuelve revisión. Se reconoce nuestra última escritura por el contenido saneado.
    if (sent.current && current.draft && JSON.stringify(sanitizeFor(scope, current.draft, legacy)) === JSON.stringify(sent.current)) {
      known.current.draftAt = current.draftAt;
    }
    sent.current = null;
    const c = revisionConflict(known.current, current);
    conflictRef.current = c;
    remoteConflict.current = c ? current : null;
    setConflict(c);
    return c ? 'conflict' : 'ok';
  }, [scope, legacy]);

  /** Serializa el guardado y verifica la versión antes de escribir. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (cancelled.current || conflictRef.current) return false;
    if (inflight.current) {
      const ok = await inflight.current;
      return ok && (!dirty.current || flush());
    }
    if (!dirty.current || !histRef.current) return true;
    setSave('saving');
    let oversized = false;
    const run = (async () => {
      const status = await inspectRemote();
      if (status !== 'ok' || !alive.current || cancelled.current || !histRef.current) {
        if (alive.current && !cancelled.current) {
          setSave(status === 'conflict' ? 'idle' : 'error');
          if (status === 'error') setSaveError('No pudimos comprobar el borrador del servidor.');
        }
        return false;
      }
      const snapshot = sanitizeFor(scope, histRef.current.present, legacy);
      if (!documentFits(snapshot)) {
        oversized = true;
        setSave('oversize');
        return false;
      }
      local.write(scope, histRef.current.present, known.current);
      dirty.current = false;
      const r = await webContent.save(scope, snapshot);
      if (r.ok) sent.current = snapshot;
      if (!alive.current || cancelled.current) return r.ok;
      if (r.ok) {
        tries.current = 0;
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
    })();
    inflight.current = run;
    const ok = await run;
    inflight.current = null;
    if (!alive.current) return ok;
    if (cancelled.current || conflictRef.current) return ok;
    if (ok && dirty.current) schedule();
    // Sin red: reintenta solo, cada vez más espaciado.
    if (!ok && !oversized) { const wait = RETRY[Math.min(tries.current, RETRY.length - 1)]; tries.current++; schedule(wait); }
    return ok;
  }, [scope, legacy, inspectRemote]);  // eslint-disable-line react-hooks/exhaustive-deps

  function schedule(wait = SAVE_DELAY) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void flush(); }, wait);
  }

  const changed = (h: History<WebDoc>) => {
    setH(h);
    dirty.current = true;
    local.write(scope, h.present, known.current);
    if (!conflictRef.current) { setSave('pending'); schedule(); }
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
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current || inflight.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('online', online);
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('online', online); window.removeEventListener('beforeunload', warn); };
  }, [flush]);

  /** ¿Otra persona publicó o cambió el borrador desde que se abrió? (se llama al volver a la pestaña y antes de publicar). */
  const checkRemote = useCallback(async () => {
    if (inflight.current) await inflight.current;
    return inspectRemote();
  }, [inspectRemote]);
  useEffect(() => {
    const vis = () => { if (document.visibilityState === 'visible' && !dirty.current) void checkRemote(); };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [checkRemote]);
  /** Conservar lo propio solo después de que la persona resuelva el conflicto. */
  const keepMine = useCallback(() => {
    const remote = remoteConflict.current;
    const current = histRef.current;
    if (!remote || !current) return;
    known.current = revision(remote);
    setLoaded({ ...revision(remote), published: sanitizeFor(scope, remote.published, legacy), hasPublished: !!remote.published, versions: remote.versions });
    setHasDraft(!!remote.draft);
    conflictRef.current = null;
    remoteConflict.current = null;
    setConflict(null);
    changed(current);
  }, [scope, legacy, flush]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Un contenido que ya está guardado en la base como borrador (volver a una versión). */
  const replaceSaved = useCallback((content: unknown) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const next = sanitizeFor(scope, content, legacy);
    const h = histRef.current;
    setH(h ? record(h, next) : historyOf(next));
    dirty.current = false;
    sent.current = next;
    local.clear(scope);
    setHasDraft(true);
    setSaveError(null);
    setRecovered(false);
    setSave('saved');
  }, [scope, legacy]);

  /** Antes de descartar: lo pendiente ya no se guarda (y se espera lo que estaba en camino). */
  const cancelPending = useCallback(async () => {
    cancelled.current = true;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    dirty.current = false;
    if (inflight.current) await inflight.current;
    dirty.current = false;
  }, []);

  const resume = useCallback(() => {
    cancelled.current = false;
    if (local.read(scope) && histRef.current) { dirty.current = true; schedule(); }
  }, [scope, flush]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    doc, loaded, loadError, hasDraft, save, saveError, update, flush, reload: load, replaceSaved, cancelPending, resume,
    undo, redo, canUndo: !!hist && canUndo(hist), canRedo: !!hist && canRedo(hist),
    recovered, dismissRecovered: () => setRecovered(false), conflict, checkRemote, keepMine,
  };
}
