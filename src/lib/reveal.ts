/**
 * "Aparecer al llegar": lo marcado con `data-reveal` (un bloque) o `data-reveal-list` (sus hijos, escalonados) entra
 * con un movimiento corto cuando llega a la pantalla, también al deslizar los capítulos de la portada en el celular.
 * Se marca con el atributo `data-in` (React no lo toca al volver a dibujar). Si no hay IntersectionObserver o la
 * persona pidió reducir movimiento, no se esconde nada.
 */
export function startReveal(): void {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const SEL = '[data-reveal], [data-reveal-list]';
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      (e.target as HTMLElement).dataset.in = '';
      io.unobserve(e.target);
    }
  }, { threshold: 0.12 });
  const scan = (root: ParentNode) => root.querySelectorAll<HTMLElement>(SEL).forEach((el) => { if (el.dataset.in === undefined) io.observe(el); });
  document.documentElement.classList.add('reveal-on');
  scan(document);
  new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach((n) => {
      if (!(n instanceof HTMLElement)) return;
      if (n.matches(SEL) && n.dataset.in === undefined) io.observe(n);
      scan(n);
    });
  }).observe(document.body, { childList: true, subtree: true });
}
