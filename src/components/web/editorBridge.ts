/**
 * La web como vista previa del editor del panel (solo con `?editor=1` dentro de su iframe: lo baja StoryLanding en ese caso,
 * nunca para la gente). Protocolo completo en src/lib/domain/webContent.ts ("Vista previa del editor").
 *
 * - Al pasar el mouse por algo editable (`data-edit`), un contorno con su nombre.
 * - Tocar elige: manda `mc-web-select` y el panel abre esa sección con el campo enfocado.
 * - Doble clic sobre un texto simple (`data-edit-text`, solo con mouse): se edita ahí mismo y manda `mc-web-edit`.
 *   Se edita una copia encima del texto (React nunca ve el DOM tocado); al salir, el texto nuevo vuelve por `mc-web-preview`.
 * - `mc-web-focus` del panel: va hasta eso (en el celular, cambia de capítulo) y lo resalta un momento.
 * - Los links no navegan (la vista previa queda en la portada) y Ctrl/Cmd+Z deshace en el panel.
 */
import { isEditTarget } from '@/lib/domain/webContent';
import { startCanvasGestures } from './canvasGestures';

const LABELS: Record<string, string> = {
  portada: 'Portada', entradas: 'Entradas', vip: 'Mesas y VIP', lineup: 'Lineup', noche: 'La noche', galeria: 'Galería',
  preguntas: 'Preguntas frecuentes', generos: 'Cinta de géneros',
  'texts.tagline': 'Frase de la portada', 'texts.doors': 'Horario de puertas', 'texts.firstBatchGone': 'Cartel de primera tanda agotada',
  'texts.vipTitle': 'Título de Mesas y VIP', 'texts.vipSubtitle': 'Bajada de Mesas y VIP', 'texts.vipTablesSoldOut': 'Aviso: sin mesas, quedan vouchers',
  'texts.vipAllSoldOutTitle': 'Todo vendido: título', 'texts.vipAllSoldOutBody': 'Todo vendido: texto', 'texts.vipOnlyVouchersLeft': 'Aviso de vouchers',
  'marca.logo': 'Logo de la cabecera', hero: 'Composición de portada', 'marca.instagram': 'Instagram', 'marca.ageNote': 'Aviso de edad',
};
const MAX: Record<string, number> = { 'texts.vipAllSoldOutBody': 300 };
/** Si no está el campo en pantalla, su sección. */
const SECTION_OF = (t: string) => t.startsWith('lineup.') ? 'lineup'
  : t === 'texts.tagline' ? 'portada' : t === 'texts.doors' ? 'noche' : t === 'texts.firstBatchGone' ? 'entradas'
  : t.startsWith('texts.vip') ? 'vip' : null;
export const labelOf = (t: string) => LABELS[t] ?? (t.startsWith('lineup.') ? 'Artista' : 'Editar');

const CSS_TEXT = `
.mc-edit-box{position:fixed;z-index:2147483000;pointer-events:none;border:2px solid #b79cff;border-radius:8px;box-shadow:0 0 0 1px rgb(0 0 0 / .5);opacity:0;transition:opacity 120ms ease-out}
.mc-edit-box[data-on]{opacity:1}
.mc-edit-box[data-flash]{border-color:#e9dcff;box-shadow:0 0 0 4px rgb(183 156 255 / .45),0 0 0 1px rgb(0 0 0 / .5)}
.mc-edit-box span{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:6px;background:#b79cff;color:#120a1f;font:600 12px/1.2 Archivo,system-ui,sans-serif;padding:4px 7px;letter-spacing:0}
.mc-edit-box[data-below] span{bottom:auto;top:100%;margin:4px 0 0}
.mc-edit-ghost{position:fixed;z-index:2147483001;margin:0;outline:2px solid #b79cff;outline-offset:3px;border-radius:4px;background:rgb(0 0 0 / .35);cursor:text;white-space:pre-wrap;overflow-wrap:anywhere}
html[data-web-inspect] [data-edit]{cursor:pointer}
@media (prefers-reduced-motion:reduce){.mc-edit-box{transition:none}}
`;

let started = false;
const post = (msg: Record<string, unknown>) => window.parent.postMessage(msg, location.origin);
const fine = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const visible = (el: Element) => el.getClientRects().length > 0;

function box(): HTMLDivElement {
  const b = document.createElement('div');
  b.className = 'mc-edit-box';
  b.setAttribute('aria-hidden', 'true');
  b.append(document.createElement('span'));
  document.body.append(b);
  return b;
}
function place(b: HTMLDivElement, el: Element | null) {
  if (!el || !visible(el)) { b.removeAttribute('data-on'); return; }
  const r = el.getBoundingClientRect();
  Object.assign(b.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
  b.toggleAttribute('data-below', r.top < 30);
  b.firstElementChild!.textContent = el.getAttribute('data-edit-label') ?? labelOf(el.getAttribute('data-edit') ?? '');
  b.setAttribute('data-on', '');
}

// ─── Marcas: qué es cada cosa de la página ────────────────────────────────────

type Dict = Record<string, unknown>;
let data: { marca: Dict; fecha: Dict } = { marca: {}, fecha: {} };
const CHAPTERS: Record<string, string> = { Fecha: 'portada', Entradas: 'entradas', VIP: 'vip', 'La noche': 'noche', 'Line-up': 'lineup', Fotos: 'galeria' };
/** Filas de "La noche" (rótulo → qué se edita). */
const FACTS: Record<string, string> = { 'Cuándo': 'texts.doors', 'Para entrar': 'marca.ageNote', 'Música': 'generos' };
/** Textos simples de una fecha que, si se ven tal cual en la página, se pueden tocar y editar ahí mismo. */
const TEXT_KEYS = ['tagline', 'firstBatchGone', 'vipTitle', 'vipSubtitle', 'vipTablesSoldOut', 'vipAllSoldOutTitle', 'vipAllSoldOutBody', 'vipOnlyVouchersLeft'];
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const mark = (el: Element | null | undefined, t: string, text = false, value?: string) => {
  if (!el) return;
  if (el.getAttribute('data-edit') !== t) el.setAttribute('data-edit', t);
  if (text) { if (!el.hasAttribute('data-edit-text')) el.setAttribute('data-edit-text', ''); } else if (el.hasAttribute('data-edit-text')) el.removeAttribute('data-edit-text');
  if (value !== undefined && el.getAttribute('data-edit-value') !== value) el.setAttribute('data-edit-value', value);
};
const all = (sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)].filter((el) => !el.closest('.visual-page'));
const str = (v: unknown) => norm(typeof v === 'string' ? v : '');

function tagAll() {
  // Lo que arma el layout (fuera de React).
  all('[data-web-marquee]').forEach((el) => mark(el, 'generos'));
  all('[data-web-home]').forEach((el) => mark(el, 'marca.logo'));
  all('[data-hero-logo]').forEach((el) => mark(el, 'hero'));
  all('[data-web-age]').forEach((el) => mark(el, 'marca.ageNote'));
  all('[data-web-faq], #preguntas').forEach((el) => mark(el, 'preguntas'));
  // Celular: cada capítulo. Compu: la portada de dos columnas, La noche al pie y lo de abajo.
  all('article[aria-roledescription="capítulo"]').forEach((el) => {
    const key = CHAPTERS[(el.getAttribute('aria-label') ?? '').split(',')[0]];
    if (key) mark(el, key);
  });
  const desk = document.querySelector('[data-original-landing]');
  if (desk) {
    mark(desk, 'portada');
    const vipOn = desk.querySelector('[aria-label="Tipo de entrada"] button:last-child[aria-pressed="true"]');
    mark(desk.querySelector('.web-card-xl'), vipOn ? 'vip' : 'entradas');
    mark(desk.querySelector(':scope > .grid-cols-3'), 'noche');
    mark(desk.querySelector(':scope > .grid-cols-3 > p:first-child'), 'texts.doors');
  }
  mark(document.querySelector('[aria-labelledby="lineup-titulo"]'), 'lineup');
  mark(document.querySelector('[aria-labelledby="fotos-titulo"]'), 'galeria');
  all('dl dt').forEach((dt) => { const t = FACTS[norm(dt.textContent)]; if (t) mark(dt.parentElement, t); });
  // Textos: lo que se ve igual que el valor que se está editando.
  const texts = (data.fecha.texts ?? {}) as Dict;
  const leaves = all('main p, main span, main h1, main h2, main dd').filter((el) => [...el.children].every((c) => c.tagName === 'BR'));
  for (const k of TEXT_KEYS) {
    const v = str(texts[k]);
    if (!v) continue;
    for (const el of leaves) if (norm(el.children.length ? (el as HTMLElement).innerText : el.textContent) === v) mark(el, `texts.${k}`, !el.closest('button,a'), v);
  }
  // El título del VIP dice "VIP" mientras sea el de siempre.
  all('article[aria-label^="VIP,"] h2').forEach((h) => mark(h, 'texts.vipTitle', true, str(texts.vipTitle)));
  // Artistas: por su nombre.
  const lineup = Array.isArray(data.fecha.lineup) ? (data.fecha.lineup as Dict[]) : [];
  const names = all('main li a, main li span');
  for (const a of lineup) {
    const name = str(a.name);
    if (!name || typeof a.id !== 'string') continue;
    for (const el of names) if (norm(el.textContent) === name) mark(el.closest('li'), `lineup.${a.id}`);
  }
  // Instagram de la marca.
  all('main a[href*="instagram.com/"]').forEach((el) => { if (norm(el.textContent).startsWith('@')) mark(el, 'marca.instagram'); });
}

export function startEditorBridge() {
  if (started) return;
  started = true;
  let inspect = true;
  const cancelGesture = startCanvasGestures(() => inspect, (change) => post({ type: 'mc-web-geometry', change }));
  document.documentElement.setAttribute('data-web-inspect', '');
  // Las marcas se ponen desde acá (la portada no carga ni un byte de esto), cada vez que la web se vuelve a dibujar.
  let retag = 0;
  new MutationObserver(() => { window.clearTimeout(retag); retag = window.setTimeout(tagAll, 60); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  tagAll();
  const style = document.createElement('style');
  style.textContent = CSS_TEXT;
  document.head.append(style);

  const hover = box();
  const sel = box();
  let hovered: Element | null = null;
  let selected: Element | null = null;
  let chosen: Element | null = null;
  let flashT = 0;
  const reposition = () => { place(hover, hovered); if (selected) place(sel, selected); };

  document.addEventListener('pointermove', (e) => {
    if (!inspect || e.pointerType !== 'mouse') return;
    const el = (e.target as Element).closest?.('[data-edit]') ?? null;
    if (el === hovered) return;
    hovered = el;
    place(hover, el);
  }, { passive: true });
  document.addEventListener('pointerleave', () => { hovered = null; place(hover, null); });
  window.addEventListener('scroll', () => { reposition(); if (ghost) commit(); }, { capture: true, passive: true });
  window.addEventListener('resize', reposition);

  // Tocar elige. Botones de una sección (pasar de capítulo, abrir el mapa) siguen andando; los links no salen de la portada.
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (target.closest('[data-canvas-handle]')) { e.preventDefault(); e.stopPropagation(); return; }
    if (target.closest('.mc-edit-ghost')) return;
    if (target.closest('.account-logout')) { e.preventDefault(); e.stopPropagation(); return; }
    const link = target.closest('a[href]');
    if (link && !link.getAttribute('href')!.startsWith('#')) e.preventDefault();
    if (!inspect) return;
    const el = target.closest('[data-edit]');
    if (!el) return;
    const t = el.getAttribute('data-edit')!;
    const control = target.closest('a,button,input,select,summary,label,[role="button"]');
    if (control && !t.includes('.') && el.contains(control) && control !== el && !link) return;
    if (t.includes('.')) { e.preventDefault(); e.stopPropagation(); }
    flash(el);
    // Un texto que se puede editar ahí mismo: se espera un instante por si es un doble clic (si no, el panel se lleva el foco).
    window.clearTimeout(pick);
    if (el.hasAttribute('data-edit-text') && fine()) pick = window.setTimeout(() => post({ type: 'mc-web-select', target: t }), 260);
    else post({ type: 'mc-web-select', target: t });
  }, true);
  document.addEventListener('auxclick', (e) => { if ((e.target as Element).closest('a[href]')) e.preventDefault(); }, true);

  let pick = 0;
  // Doble clic: editar el texto ahí mismo (solo con mouse: en el celular se edita en la hoja de ajustes).
  let ghost: HTMLDivElement | null = null;
  let editing: { el: HTMLElement; target: string; start: string } | null = null;
  function commit(cancel = false) {
    if (!ghost || !editing) return;
    const limit = Number(editing.el.getAttribute('data-edit-max'));
    const max = limit > 0 ? limit : MAX[editing.target] ?? 160;
    const raw = ghost.innerText || '';
    const value = (max === 500 ? raw : raw.replace(/\s*\n\s*/g, ' ')).trim().slice(0, max);
    const { el, target, start } = editing;
    ghost.remove();
    ghost = null;
    editing = null;
    el.style.visibility = '';
    if (!cancel && value !== start) post({ type: 'mc-web-edit', target, value });
  }
  document.addEventListener('dblclick', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-edit-text]');
    if (!inspect || !el || !fine()) return;
    e.preventDefault();
    window.clearTimeout(pick);
    const target = el.getAttribute('data-edit')!;
    const start = el.getAttribute('data-edit-value') ?? (el.textContent ?? '').trim();
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    ghost = document.createElement('div');
    ghost.className = 'mc-edit-ghost';
    try { ghost.contentEditable = 'plaintext-only'; } catch { ghost.contentEditable = 'true'; }
    if (ghost.contentEditable !== 'plaintext-only') ghost.contentEditable = 'true';
    ghost.setAttribute('role', 'textbox');
    ghost.setAttribute('aria-label', el.getAttribute('data-edit-label') ?? labelOf(target));
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStretch', 'fontVariationSettings', 'lineHeight', 'letterSpacing', 'textTransform', 'textAlign', 'color', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const) {
      (ghost.style as unknown as Record<string, string>)[k] = cs[k];
    }
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${Math.max(r.width, 120)}px`, minHeight: `${r.height}px` });
    ghost.textContent = start;
    editing = { el, target, start };
    el.style.visibility = 'hidden';
    document.body.append(ghost);
    ghost.focus();
    const range = document.createRange();
    range.selectNodeContents(ghost);
    const s = getSelection();
    s?.removeAllRanges();
    s?.addRange(range);
    ghost.addEventListener('keydown', (k) => {
      if (k.key === 'Enter' && !k.shiftKey) { k.preventDefault(); commit(); }
      if (k.key === 'Escape') { k.preventDefault(); commit(true); }
      k.stopPropagation();
    });
    ghost.addEventListener('blur', () => commit());
  });

  // Deshacer / rehacer van al panel (el historial vive allá).
  document.addEventListener('keydown', (e) => {
    if (!inspect || !(e.ctrlKey || e.metaKey) || ghost) return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') { e.preventDefault(); post({ type: 'mc-web-undo', redo: k === 'y' || e.shiftKey }); }
  });

  function flash(el: Element) {
    chosen?.removeAttribute('data-canvas-selected');
    chosen = el;
    if (el.hasAttribute('data-canvas-block')) el.setAttribute('data-canvas-selected', '');
    selected = el;
    place(sel, el);
    sel.setAttribute('data-flash', '');
    window.clearTimeout(flashT);
    flashT = window.setTimeout(() => { sel.removeAttribute('data-flash'); sel.removeAttribute('data-on'); selected = null; }, 1600);
  }

  /** Va hasta lo que enfocó el panel: en el celular cambia de capítulo; después lo centra y lo resalta. */
  function focusOn(target: string) {
    const find = (t: string) => [...document.querySelectorAll(`[data-edit="${CSS.escape(t)}"]`)].filter(visible);
    let list = find(target);
    if (!list.length) { const s = SECTION_OF(target); if (s) list = find(s); }
    if (!list.length) return;
    // Primero lo que ya se ve (el capítulo actual), si no el primero.
    const el = list.find((x) => !x.closest('[aria-hidden="true"]')) ?? list[0];
    const chapter = el.closest<HTMLElement>('article[data-i]');
    const go = chapter?.getAttribute('aria-hidden') === 'true';
    // Cambia de capítulo como lo haría la gente: con su botón en la tira de capítulos.
    if (go) document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Capítulos"] button')[Number(chapter!.dataset.i)]?.click();
    window.setTimeout(() => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!chapter || chapter !== el) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduce || go ? 'auto' : 'smooth' });
      window.setTimeout(() => flash(el), reduce ? 0 : 250);
    }, go ? 450 : 0);
  }

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    if (inspect && e.data?.type === 'mc-web-focus' && isEditTarget(e.data.target)) focusOn(e.data.target);
    if (inspect && e.data?.type === 'mc-web-animate' && isEditTarget(e.data.target)) {
      const el = document.querySelector<HTMLElement>(`[data-edit="${CSS.escape(e.data.target)}"][data-visual-motion]`);
      if (el) { el.classList.remove('visual-run'); void el.offsetWidth; el.classList.add('visual-run'); }
    }
    // Lo que se está editando: sirve para reconocer cada texto en la página.
    if (e.data?.type === 'mc-web-preview') {
      inspect = e.data.inspect !== false;
      document.documentElement.toggleAttribute('data-web-inspect', inspect);
      if (!inspect) {
        cancelGesture();
        chosen?.removeAttribute('data-canvas-selected');
        chosen = null;
        window.clearTimeout(pick);
        window.clearTimeout(flashT);
        commit(true);
        hovered = selected = null;
        place(hover, null); place(sel, null);
      }
      data = { marca: e.data.marca ?? {}, fecha: e.data.fecha ?? {} };
      window.setTimeout(tagAll, 60);
    }
  });
  // Pide de nuevo lo que se edita: el primer envío del panel pudo llegar antes de que esto se bajara.
  post({ type: 'mc-web-preview-ready' });
}
