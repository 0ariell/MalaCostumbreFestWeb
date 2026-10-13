/**
 * Rutas internas del panel (plan 13 · A.4): tocar una sección cambia la vista sin recargar la página,
 * sin volver a verificar la sesión y sin volver a pedir los datos. La dirección sigue siendo real
 * (/panel/ventas): recargar o compartir el link funciona igual (cada dirección tiene su página).
 */
import { useEffect, useState } from 'react';
import { confirmLeave, hasUnsavedChanges } from '@/lib/hooks/navigation';
import { SECTIONS } from './nav';

const PREFIX = /^\/panel(?:\/([^/?#]*))?\/?$/;
export function sectionFromPath(path: string): string | null {
  const m = PREFIX.exec(path);
  if (!m) return null;
  const s = m[1] ?? '';
  return SECTIONS.includes(s) ? s : null;
}

/** Cambia de sección sin recargar. Devuelve false si no es una dirección del panel. */
export function navigate(url: string, { replace = false } = {}): boolean {
  const target = new URL(url, location.href);
  if (target.origin !== location.origin || sectionFromPath(target.pathname) === null) return false;
  if (target.pathname + target.search === location.pathname + location.search) return true;
  if (!confirmLeave()) return true;
  // Desde una hoja o cartel abierto (que agregó su propio paso al historial), se reemplaza ese paso:
  // así "atrás" vuelve a la sección anterior y no a la hoja.
  const fromLayer = !!history.state?.mcLayer;
  history[replace || fromLayer ? 'replaceState' : 'pushState']({}, '', target.pathname + target.search + target.hash);
  window.dispatchEvent(new Event('mc:navigate'));
  window.scrollTo({ top: 0 });
  return true;
}

/** Sección actual + intercepta los links del panel (los de menú y los de adentro de cada sección). */
export function usePanelSection(initial: string): string {
  const [section, setSection] = useState(initial);
  useEffect(() => {
    let shown = location.pathname + location.search;
    const update = () => { shown = location.pathname + location.search; setSection(sectionFromPath(location.pathname) ?? ''); };
    const onPop = () => {
      const now = location.pathname + location.search;
      // Atrás/adelante con cambios sin guardar: si la persona no confirma, se queda donde estaba.
      if (now !== shown && hasUnsavedChanges() && !confirmLeave()) { history.pushState({}, '', shown); return; }
      update();
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      if (navigate(a.href)) e.preventDefault();
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('mc:navigate', update);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('mc:navigate', update);
      document.removeEventListener('click', onClick);
    };
  }, []);
  return section;
}
