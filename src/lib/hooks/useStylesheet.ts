import { useEffect, useState } from 'react';

/**
 * Agrega una hoja de estilos al entrar a una pantalla y avisa cuando ya cargó (plan F5.6). Sirve para que los estilos
 * grandes de una sección (el editor de la web) no bajen con todo el panel: Astro sube al HTML el CSS de todo lo que se
 * importa, aunque el código se cargue tarde. Se importa con `?url` y se pide acá. Si falla, igual se muestra (sin estilos
 * propios) para no dejar la pantalla trabada. La hoja queda puesta al salir: volver a entrar no la pide de nuevo.
 */
export function useStylesheet(href: string): boolean {
  const find = () => (typeof document === 'undefined' ? null : document.querySelector<HTMLLinkElement>(`link[data-hoja="${CSS.escape(href)}"]`));
  const [ready, setReady] = useState(() => find()?.dataset.lista === '1');
  useEffect(() => {
    let link = find();
    if (link?.dataset.lista === '1') { setReady(true); return; }
    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.hoja = href;
      document.head.appendChild(link);
    }
    const el = link;
    const done = () => { el.dataset.lista = '1'; setReady(true); };
    el.addEventListener('load', done);
    el.addEventListener('error', done);
    return () => { el.removeEventListener('load', done); el.removeEventListener('error', done); };
  }, [href]);
  return ready;
}
