/**
 * "Aparecer al llegar": lo marcado con `data-reveal` (un bloque) o `data-reveal-list` (sus hijos, escalonados) entra
 * con un movimiento corto cuando llega a la pantalla, también al deslizar los capítulos de la portada en el celular.
 * Se marca con el atributo `data-in` (React no lo toca al volver a dibujar). Si no hay IntersectionObserver o la
 * persona pidió reducir movimiento, no se esconde nada.
 */
export function startReveal(): void {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches || new URLSearchParams(location.search).get('editor') === '1') return;
  const SEL = '[data-reveal], [data-reveal-list]';
  // También las páginas de texto y los formularios escritos en Astro comparten la entrada.
  const AUTO = 'main h1, main h2, main form, main .member-header, main .board-prose';
  const seen = new WeakSet<HTMLElement>();
  const io = new IntersectionObserver((entries) => {
    let animated = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      // Una respuesta grande no crea decenas de capas animadas en un teléfono.
      if (animated++ >= 12 || document.hidden) el.dataset.revealStatic = '';
      el.dataset.in = '';
      io.unobserve(e.target);
    }
  }, { threshold: 0.01 });
  const enroll = (el: HTMLElement) => {
    if (seen.has(el)) return;
    seen.add(el);
    if (el.closest('[role="status"], [aria-busy="true"], dialog')) {
      el.dataset.revealStatic = '';
      el.dataset.in = '';
      return;
    }
    if (!el.matches(SEL)) el.dataset.reveal = '';
    if (el.dataset.in === undefined) io.observe(el);
  };
  const scan = (root: HTMLElement) => {
    if (root.matches(`${SEL}, ${AUTO}`)) enroll(root);
    root.querySelectorAll<HTMLElement>(`${SEL}, ${AUTO}`).forEach(enroll);
  };
  document.documentElement.classList.add('reveal-on');
  scan(document.body);
  let stopped = false;
  const mutations = new MutationObserver((records) => {
    // MutationObserver ya agrupa el commit de React y corre antes de pintar. Posponer el alta
    // a requestAnimationFrame dejaba ver los títulos automáticos un fotograma antes de ocultarlos.
    const roots = new Set<HTMLElement>();
    for (const r of records) r.addedNodes.forEach((n) => {
      if (n instanceof HTMLElement) roots.add(n);
    });
    if (stopped) return;
    for (const root of roots) {
      let parent = root.parentElement;
      while (parent && !roots.has(parent)) parent = parent.parentElement;
      if (root.isConnected && !parent) scan(root);
    }
  });
  mutations.observe(document.body, { childList: true, subtree: true });
  // Tab y accesos rápidos nunca esperan a una animación para mostrar el control enfocado.
  document.addEventListener('focusin', (event) => {
    if (!(event.target instanceof HTMLElement)) return;
    for (let el: HTMLElement | null = event.target; el; el = el.parentElement) {
      if (el.matches(SEL)) { el.dataset.revealStatic = ''; el.dataset.in = ''; io.unobserve(el); }
    }
  });
  reduced.addEventListener?.('change', () => {
    if (!reduced.matches) return;
    stopped = true;
    io.disconnect();
    mutations.disconnect();
    document.documentElement.classList.remove('reveal-on');
  });
}
