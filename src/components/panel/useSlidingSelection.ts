import { useLayoutEffect, useRef } from 'react';

/** Una única selección viaja entre links. ResizeObserver acompaña los menús plegables. */
export function useSlidingSelection<T extends HTMLElement>(activeKey: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    const marker = root?.querySelector<HTMLElement>(':scope > .panel-selection');
    if (!root || !marker) return;
    const update = () => {
      const active = root.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active || active.closest('[inert]')) { marker.hidden = true; return; }
      marker.hidden = false;
      const box = active.getBoundingClientRect(), origin = root.getBoundingClientRect();
      marker.style.width = `${box.width}px`;
      marker.style.height = `${box.height}px`;
      marker.style.transform = `translate3d(${box.left - origin.left - root.clientLeft + root.scrollLeft}px, ${box.top - origin.top - root.clientTop + root.scrollTop}px, 0)`;
    };
    update();
    const frame = requestAnimationFrame(() => { marker.dataset.ready = 'true'; });
    const observer = new ResizeObserver(update);
    observer.observe(root);
    const active = root.querySelector('[aria-current="page"]');
    if (active) observer.observe(active);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [activeKey]);
  return ref;
}
