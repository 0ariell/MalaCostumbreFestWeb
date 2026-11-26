import { useRef, useState, type PointerEvent } from 'react';
import {
  BLOCK_NAMES, MAX_BLOCKS, MAX_SECTIONS, blockName, blockTarget, canHostTickets, campaignMs, hasTickets, moveLayoutBlock, sectionTarget,
  type LayoutSection, type WebLayout,
} from '@/lib/domain/webLayout';
import { EIcon as Icon } from './icons';
import { move, newId } from './model';

export type UpdateLayout = (change: (layout: WebLayout) => WebLayout, key?: string) => void;
type Location = { section: string; block?: string };
type Drop = Location & { after: boolean };
const same = (a: Location | null, b: Location | null) => a?.section === b?.section && a?.block === b?.block;
const description = (s: LayoutSection) => {
  if (hasTickets(s)) return 'Incluye la venta';
  const status = s.starts && campaignMs(s.starts) > Date.now() ? 'Programada' : s.ends && campaignMs(s.ends) <= Date.now() ? 'Terminada' : '';
  return [status, `${s.blocks.length} ${s.blocks.length === 1 ? 'bloque' : 'bloques'}`].filter(Boolean).join(' · ');
};

export function LayoutOutline({ layout, selected, update, open }: {
  layout: WebLayout; selected?: string; update: UpdateLayout; open: (target: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Location | null>(null);
  const landing = useRef<Drop | null>(null);
  const [from, setFrom] = useState<Location | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [message, setMessage] = useState('');
  const [closed, setClosed] = useState<string[]>([]);

  function allowed(from: Location, to: Location) {
    if (same(from, to) || (!from.block && !!to.block)) return false;
    if (!from.block) return true;
    const dest = layout.sections.find((s) => s.id === to.section);
    const block = layout.sections.find((s) => s.id === from.section)?.blocks.find((b) => b.id === from.block);
    return !!dest && !!block && (from.section === to.section ||
      (dest.blocks.length < MAX_BLOCKS && (block.kind !== 'tickets' || canHostTickets(dest))));
  }

  function reorder(source: Location, dest: Drop) {
    if (!allowed(source, dest)) return;
    if (!source.block) {
      const from = layout.sections.findIndex((s) => s.id === source.section);
      const to = layout.sections.filter((s) => s.id !== source.section).findIndex((s) => s.id === dest.section) + (dest.after ? 1 : 0);
      update((d) => ({ ...d, sections: move(d.sections, from, to) }));
      setMessage(`Sección movida a la posición ${to + 1}`);
      return;
    }
    const target = layout.sections.find((s) => s.id === dest.section)!;
    const rest = target.blocks.filter((b) => b.id !== source.block);
    const to = dest.block ? rest.findIndex((b) => b.id === dest.block) + (dest.after ? 1 : 0) : rest.length;
    update((d) => moveLayoutBlock(d, source.block!, dest.section, to));
    // Mostrar el resultado incluso si se soltó sobre una sección plegada.
    setClosed((old) => old.filter((id) => id !== dest.section));
    setMessage(`Bloque movido a ${target.name}, posición ${to + 1}`);
  }

  function pointerMove(e: PointerEvent<HTMLButtonElement>) {
    const origin = drag.current;
    if (!origin) return;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const row = under?.closest<HTMLElement>(origin.block ? '[data-layout-drop]' : '[data-layout-drop="section"]');
    const section = row?.dataset.section;
    if (row && section && root.current?.contains(row)) {
      const bounds = row.getBoundingClientRect();
      const next: Drop = { section, block: row.dataset.block, after: e.clientY > (bounds.top + bounds.bottom) / 2 };
      landing.current = allowed(origin, next) ? next : null;
    } else landing.current = null;
    setDrop((previous) => same(previous, landing.current) && previous?.after === landing.current?.after ? previous : landing.current);
  }
  function cleanup() {
    drag.current = null;
    landing.current = null;
    setFrom(null);
    setDrop(null);
  }
  function handle(location: Location, items: { id: string }[], index: number, name: string) {
    return <button type="button" className="ew-handle" title="Arrastrar. También podés usar las flechas."
      aria-label={`Mover ${name} (${index + 1} de ${items.length})`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = location;
        setFrom(location);
      }}
      onPointerMove={pointerMove} onPointerCancel={cleanup} onLostPointerCapture={cleanup}
      onPointerUp={() => { if (drag.current && landing.current) reorder(drag.current, landing.current); cleanup(); }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const after = e.key === 'ArrowDown';
        const neighbor = items[index + (after ? 1 : -1)];
        if (neighbor) reorder(location, location.block ? { ...location, block: neighbor.id, after } : { section: neighbor.id, after });
      }}><Icon name="grip" size={18} /></button>;
  }
  function dropAttr(location: Location) {
    if (!drop || !same(location, drop)) return undefined;
    if (from?.block && !location.block) return 'inside';
    return drop.after ? 'after' : 'before';
  }
  function add() {
    const id = newId('s');
    update((d) => d.sections.length < MAX_SECTIONS
      ? { ...d, sections: [...d.sections, { id, name: 'Nueva sección', blocks: [] }] } : d);
    open(sectionTarget(id));
  }

  return <div ref={root} className="ew-layout-tree">
    <div className="ew-tree-heading">
      <h3 className="ew-outline-title">Secciones y bloques</h3>
      <button type="button" className="ew-chip-btn" disabled={layout.sections.length >= MAX_SECTIONS} onClick={add}><Icon name="plus" size={16} />Sección</button>
    </div>
    <ul aria-label="Secciones del lienzo" className="ew-tree-list">
      {layout.sections.map((s, index) => {
        const target = sectionTarget(s.id);
        const location = { section: s.id };
        const expanded = !closed.includes(s.id);
        return <li key={s.id}>
          <div className="ew-tree-row ew-tree-section" data-layout-drop="section" data-section={s.id}
            data-drop={dropAttr(location)} data-moving={!!from && same(from, location) || undefined}>
            <button type="button" className="ew-tool ew-tree-expand" aria-expanded={expanded} aria-controls={`ew-blocks-${s.id}`}
              aria-label={`${expanded ? 'Plegar' : 'Desplegar'} ${s.name}`} onClick={() => setClosed((old) => expanded ? [...old, s.id] : old.filter((id) => id !== s.id))}>
              <Icon name="chevron" size={15} />
            </button>
            <button type="button" className="ew-tree-pick" aria-current={selected === target ? 'true' : undefined} data-layout-select={target} onClick={() => open(target)}>
              <span>{s.name}</span><small>{description(s)}</small>
            </button>
            {handle(location, layout.sections, index, s.name)}
          </div>
          <ul id={`ew-blocks-${s.id}`} className="ew-tree-children" hidden={!expanded}>
            {s.blocks.map((block, i) => {
              const location = { section: s.id, block: block.id }, target = blockTarget(block.id);
              return <li key={block.id} className="ew-tree-row" data-layout-drop="block" data-section={s.id} data-block={block.id}
                data-drop={dropAttr(location)} data-moving={!!from && same(from, location) || undefined}>
                <button type="button" className="ew-tree-pick" data-layout-select={target} aria-current={selected === target ? 'true' : undefined} onClick={() => open(target)}>
                  <span>{blockName(block)}</span>{block.text && <small>{BLOCK_NAMES[block.kind]}</small>}
                </button>
                {handle(location, s.blocks, i, blockName(block))}
              </li>;
            })}
            {!s.blocks.length && <li className="ew-tree-empty">Todavía sin bloques</li>}
          </ul>
        </li>;
      })}
    </ul>
    <p className="sr-only" role="status">{message}</p>
  </div>;
}
