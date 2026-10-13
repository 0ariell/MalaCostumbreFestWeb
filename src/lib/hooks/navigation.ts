/**
 * Navegación y botón atrás (plan 13 · A.3).
 *  - useBackToClose: hojas, menús y carteles se cierran con el botón atrás del celular.
 *  - Cambios sin guardar: los formularios avisan antes de salir (navegar, recargar o cerrar).
 *  - useUrlParam: filtros y búsquedas en la dirección (se pueden compartir y sobreviven a volver).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

// ---------------------------------------------------------------------------
// Atrás cierra lo que está abierto
// ---------------------------------------------------------------------------
let layer = 0;
/** Mientras `open` es true, el botón atrás llama a `onClose` en vez de salir de la página. */
export function useBackToClose(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const id = ++layer;
    history.pushState({ ...(history.state ?? {}), mcLayer: id }, '');
    let poppedByBack = false;
    const onPop = () => { poppedByBack = true; closeRef.current(); };
    window.addEventListener('popstate', onPop, { once: true });
    return () => {
      window.removeEventListener('popstate', onPop);
      // Se cerró con el botón "Cerrar" (no con atrás): se saca el paso que agregamos.
      if (!poppedByBack && history.state?.mcLayer === id) history.back();
    };
  }, [open]);
}

// ---------------------------------------------------------------------------
// Cambios sin guardar
// ---------------------------------------------------------------------------
const dirty = new Set<string>();
export const LEAVE_MESSAGE = 'Tenés cambios sin guardar. Si salís, se pierden. ¿Salir igual?';
export function hasUnsavedChanges() { return dirty.size > 0; }
/** true si se puede salir (no hay cambios o la persona confirmó descartarlos). */
export function confirmLeave(): boolean {
  if (!dirty.size) return true;
  const ok = window.confirm(LEAVE_MESSAGE);
  if (ok) dirty.clear();
  return ok;
}
let counter = 0;
/** Registra un formulario con cambios sin guardar mientras `isDirty` sea true. */
export function useUnsavedGuard(isDirty: boolean) {
  const id = useRef('');
  if (!id.current) id.current = `f${++counter}`;
  useEffect(() => {
    const key = id.current;
    if (isDirty) dirty.add(key); else dirty.delete(key);
    return () => { dirty.delete(key); };
  }, [isDirty]);
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } });
}

// ---------------------------------------------------------------------------
// Filtros en la dirección
// ---------------------------------------------------------------------------
const read = (key: string) => (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get(key));
/** Un parámetro de la URL como estado. Reemplaza (no suma pasos al historial). */
export function useUrlParam(key: string, fallback = ''): [string, (v: string) => void] {
  const [value, setValue] = useState(() => read(key) ?? fallback);
  useEffect(() => {
    const sync = () => setValue(read(key) ?? fallback);
    window.addEventListener('popstate', sync);
    window.addEventListener('mc:navigate', sync);
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('mc:navigate', sync); };
  }, [key, fallback]);
  const set = useCallback((v: string) => {
    setValue(v);
    const params = new URLSearchParams(location.search);
    if (v && v !== fallback) params.set(key, v); else params.delete(key);
    const qs = params.toString();
    history.replaceState(history.state, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }, [key, fallback]);
  return [value, set];
}
