import type { CanvasChange, LayoutDevice } from '@/lib/domain/webLayout';

const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max));

export function startCanvasGestures(active: () => boolean, post: (change: CanvasChange) => void) {
  type Gesture = {
    id: string; mode: 'move' | 'resize'; pointer: number; source: HTMLElement; block: HTMLElement;
    origin: DOMRect; startX: number; startY: number; x: number; y: number; raf: number; device: LayoutDevice;
    ghost: HTMLDivElement; label: HTMLSpanElement; height: boolean; change?: CanvasChange;
  };
  let drag: Gesture | undefined;

  function update(g: Gesture) {
    const dx = g.x - g.startX, dy = g.y - g.startY;
    const pointerSection = document.elementsFromPoint(g.x, g.y)
      .map((el) => el.closest<HTMLElement>('[data-canvas-section]')).find(Boolean);
    const dest = g.mode === 'move' ? pointerSection ?? g.source : g.source;
    const area = dest.getBoundingClientRect();
    if (!area.width) return;
    // Para botones el marco coincide con la píldora y no con toda la columna.
    const width = Math.min(g.mode === 'resize' ? Math.max(44, g.origin.width + dx) : g.origin.width, area.width);
    const height = g.mode === 'resize' && g.height ? Math.max(44, g.origin.height + dy) : g.origin.height;
    const left = area.left + clamp((g.mode === 'move' ? g.origin.left + dx : g.origin.left) - area.left, area.width - width);
    const sectionHeight = Math.max(1, area.height);
    const top = g.mode === 'move'
      ? area.top + clamp(g.origin.top + dy - area.top, sectionHeight - Math.min(height, sectionHeight))
      : g.origin.top;
    Object.assign(g.ghost.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    g.label.textContent = `${Math.round(width)} × ${Math.round(height)}`;
    g.change = {
      id: g.id, section: dest.dataset.canvasSection!, device: g.device, width: width * 100 / area.width,
      ...(g.mode === 'move' ? { x: (left - area.left) * 100 / area.width, y: (top - area.top) * 100 / sectionHeight, sectionHeight: Math.max(sectionHeight, height) } : {}),
      ...(g.mode === 'resize' && g.height ? { height } : {}),
    };
  }

  function finish(commit = false) {
    const g = drag;
    if (!g) return;
    drag = undefined;
    window.cancelAnimationFrame(g.raf);
    g.ghost.remove();
    if (commit && active() && g.change && Math.hypot(g.x - g.startX, g.y - g.startY) >= 3) post(g.change);
  }
  function paint() {
    const g = drag;
    if (!g) return;
    if (!active() || !g.block.isConnected) { finish(); return; }
    if (g.mode === 'move') {
      const edge = 40;
      if (g.y < edge) window.scrollBy(0, -Math.min(14, edge - g.y));
      if (g.y > window.innerHeight - edge) window.scrollBy(0, Math.min(14, g.y - window.innerHeight + edge));
    }
    update(g);
    g.raf = window.requestAnimationFrame(paint);
  }
  document.addEventListener('pointerdown', (e) => {
    const handle = (e.target as Element).closest<HTMLButtonElement>('[data-canvas-handle]');
    const block = handle?.closest<HTMLElement>('[data-canvas-block]');
    const source = block?.closest<HTMLElement>('[data-canvas-section]');
    const device = source?.closest<HTMLElement>('[data-canvas-device]')?.dataset.canvasDevice as LayoutDevice | undefined;
    if (!active() || e.button !== 0 || !handle || !block || !source || !device) return;
    finish();
    e.preventDefault();
    const button = block.dataset.kind === 'button';
    const origin = (button ? block.querySelector('a') ?? block : block).getBoundingClientRect();
    handle.setPointerCapture(e.pointerId);
    const ghost = document.createElement('div'), label = document.createElement('span');
    ghost.className = 'visual-gesture';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.append(label);
    document.body.append(ghost);
    drag = { id: block.dataset.canvasBlock!, mode: handle.dataset.canvasHandle === 'resize' ? 'resize' : 'move',
      pointer: e.pointerId, source, block, origin, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
      raf: 0, ghost, label, device, height: button || !['logo', 'image', 'video'].includes(block.dataset.kind ?? '') };
    paint();
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (drag?.pointer !== e.pointerId) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
  }, { passive: true });
  document.addEventListener('pointerup', (e) => {
    if (drag?.pointer !== e.pointerId) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    update(drag);
    finish(true);
  }, true);
  for (const name of ['pointercancel', 'lostpointercapture'] as const) {
    document.addEventListener(name, (e) => { if (drag?.pointer === e.pointerId) finish(); }, true);
  }
  document.addEventListener('keydown', (e) => {
    if (drag && e.key === 'Escape') { e.preventDefault(); finish(); return; }
    if (!active() || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const handle = (e.target as Element).closest<HTMLElement>('[data-canvas-handle]');
    const block = handle?.closest<HTMLElement>('[data-canvas-block]');
    const section = block?.closest<HTMLElement>('[data-canvas-section]');
    const device = section?.closest<HTMLElement>('[data-canvas-device]')?.dataset.canvasDevice as LayoutDevice | undefined;
    if (!handle || !block || !section || !device) return;
    e.preventDefault();
    const area = section.getBoundingClientRect();
    if (!area.width || !area.height) return;
    const rect = (block.dataset.kind === 'button' ? block.querySelector('a') ?? block : block).getBoundingClientRect();
    const step = e.shiftKey ? 1 : 8;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    const base = { id: block.dataset.canvasBlock!, section: section.dataset.canvasSection!, device, width: rect.width * 100 / area.width };
    if (handle.dataset.canvasHandle === 'resize') {
      post({ ...base, width: Math.max(44, rect.width + dx) * 100 / area.width,
        ...(dy && !['logo', 'image', 'video'].includes(block.dataset.kind ?? '') ? { height: rect.height + dy } : {}) });
    } else {
      post({ ...base, x: clamp(rect.left + dx - area.left, area.width - rect.width) * 100 / area.width,
        y: clamp(rect.top + dy - area.top, area.height - rect.height) * 100 / area.height, sectionHeight: area.height });
    }
  });
  window.addEventListener('blur', () => finish());
  return () => finish();
}
