/**
 * Baja de antemano otra página y su código, sin ejecutarlo (plan de escalado F4.5): al tocar el link abre al instante.
 * Pide el HTML (queda en la caché del navegador) y deja en "prefetch" los scripts que esa página va a cargar
 * (islas de Astro y sus dependencias). Una vez por página y visita; si algo falla no pasa nada (la página carga igual).
 */
const done = new Set<string>();

export function prefetchPage(href: string): void {
  if (typeof document === 'undefined' || done.has(href)) return;
  done.add(href);
  // Con ahorro de datos o conexión lenta, no se adelanta nada.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '')) return;
  void fetch(href, { credentials: 'same-origin' }).then((r) => (r.ok ? r.text() : '')).then((html) => {
    for (const url of pageScripts(html, location.origin)) {
      if (document.querySelector(`link[rel="prefetch"][href="${CSS.escape(url)}"]`)) continue;
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'script';
      // Los módulos se piden en modo CORS: el adelanto tiene que ir igual para que el navegador lo reutilice.
      link.crossOrigin = 'anonymous';
      link.href = url;
      document.head.appendChild(link);
    }
  }).catch(() => { done.delete(href); /* se puede reintentar; la página carga igual al tocar el link */ });
}

/** Los scripts propios que carga una página de Astro: islas, módulos y la lista completa que deja `scripts/preload.mjs`. */
export function pageScripts(html: string, origin: string): string[] {
  const out = new Set<string>();
  const re = /(?:component-url=|renderer-url=|src=|href=|[[,])"(\/_astro\/[^"]+\.js)"/g;
  for (const m of html.matchAll(re)) out.add(new URL(m[1], origin).href);
  return [...out];
}
