/**
 * El esquema de la página (como el editor de temas de Shopify): las secciones en el orden real, cada una con su ícono,
 * un resumen, el ojo para mostrarla u ocultarla y la manija para ordenarla. Tocar una fila entra a sus ajustes.
 * Ordenar: arrastrar la manija (pointer events, sirve con el dedo y con el mouse) o, con la manija enfocada, flechas
 * arriba/abajo. Portada y Entradas son fijas (sin ellas no se puede comprar).
 */
import { createContext, useContext, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { EIcon as Icon } from './icons';
import { FIXED_SECTIONS, TITLE_FONTS, type SectionId, type WebBrand, type WebEvent, type WebTheme } from '@/lib/domain/webContent';
import { move } from './model';
import { FONT_VIBES } from './StyleEditor';
import { NODES, type NodeId } from './targets';
import { LayoutOutline } from './LayoutOutline';

const sectionText = (ev: WebEvent, brand: WebBrand, id: SectionId): string => {
  switch (id) {
    case 'portada': return ev.texts.tagline || 'Sin frase';
    case 'entradas': return 'Las tandas a la venta';
    case 'vip': return ev.texts.vipTitle || 'Mesas y VIP';
    case 'lineup': { const n = ev.lineup.filter((a) => a.name.trim() && !a.hidden).length; return n ? `${n} ${n === 1 ? 'artista' : 'artistas'}` : 'Sin artistas'; }
    case 'noche': return ev.texts.doors || 'Horario a confirmar';
    case 'galeria': return ev.gallery.length ? `${ev.gallery.length} ${ev.gallery.length === 1 ? 'foto' : 'fotos'}` : 'Sin fotos: no aparece';
    case 'preguntas': { const n = brand.faq.filter((f) => !f.hidden).length; return `${n} ${n === 1 ? 'pregunta' : 'preguntas'}`; }
  }
};

export function styleSummary(t: WebTheme) {
  return <><span className="ew-dots" aria-hidden>{[t.bg, t.primary, t.accent].map((c, i) => <i key={i} style={{ background: c }} />)}</span>{FONT_VIBES[t.titleFont] ?? TITLE_FONTS.find((f) => f.id === t.titleFont)?.label}</>;
}

export const OutlineSelection = createContext<NodeId | null>(null);

/** Una fila del esquema. */
function Row({ icon, label, summary, onOpen, tag, off, tools, rowRef, style, dragging }: {
  icon: NodeId; label: string; summary?: ReactNode; onOpen: () => void; tag?: ReactNode; off?: boolean; tools?: ReactNode;
  rowRef?: (el: HTMLLIElement | null) => void; style?: CSSProperties; dragging?: boolean;
}) {
  return (
    <li ref={rowRef} className="ew-row" data-off={off || undefined} data-dragging={dragging || undefined} style={style}>
      <button type="button" className="ew-row-main" data-node={icon} aria-current={useContext(OutlineSelection) === icon ? 'true' : undefined} onClick={onOpen}>
        <span className="ew-row-icon" aria-hidden><Icon name={NODES[icon].icon} size={19} /></span>
        <span className="min-w-0 flex-1">
          <span className="ew-row-title">{label}{tag}</span>
          {summary && <span className="ew-row-summary">{summary}</span>}
        </span>
        <Icon name="chevron" size={17} className="ew-row-chevron" />
      </button>
      {tools}
    </li>
  );
}

function Eye({ on, name, onChange }: { on: boolean; name: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className="ew-eye" aria-pressed={on} aria-label={`Mostrar ${name} en la web`}
      title={on ? `Se ve. Tocá para ocultar` : 'Oculta. Tocá para mostrar'} onClick={() => onChange(!on)}>
      <Icon name={on ? 'eye' : 'eyeOff'} size={19} />
    </button>
  );
}

/** Esquema de una fecha. */
export function EventOutline({ ev, brand, theme, ownStyle, update, open, selected }: {
  ev: WebEvent; brand: WebBrand; theme: WebTheme; ownStyle: boolean;
  update: (fn: (e: WebEvent) => WebEvent, key?: string) => void; open: (target: string) => void;
  selected?: string;
}) {
  const fixed = ev.sections.filter((s) => FIXED_SECTIONS.includes(s.id));
  const movable = ev.sections.filter((s) => !FIXED_SECTIONS.includes(s.id));
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; heights: number[]; mids: number[]; start: number } | null>(null);
  const [said, setSaid] = useState('');
  const reorder = (from: number, to: number) => {
    if (from === to || to < 0 || to >= movable.length) return;
    const next = move(movable, from, to);
    update((e) => ({ ...e, sections: [...fixed, ...next] }));
    setSaid(`${NODES[movable[from].id].label}: lugar ${to + 1} de ${movable.length}`);
  };
  const setOn = (id: SectionId, on: boolean) => update((e) => ({ ...e, sections: e.sections.map((x) => (x.id === id ? { ...x, on } : x)) }));

  const down = (i: number) => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rects = rows.current.slice(0, movable.length).map((r) => r!.getBoundingClientRect());
    setDrag({ from: i, to: i, dy: 0, heights: rects.map((r) => r.height), mids: rects.map((r) => r.top + r.height / 2), start: e.clientY });
  };
  const moveP = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    const dy = e.clientY - drag.start;
    const center = drag.mids[drag.from] + dy;
    let to = drag.from;
    while (to < movable.length - 1 && center > drag.mids[to + 1]) to++;
    while (to > 0 && center < drag.mids[to - 1]) to--;
    setDrag({ ...drag, dy, to });
  };
  const up = () => { if (drag) { reorder(drag.from, drag.to); setDrag(null); } };
  const keys = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); reorder(i, i - 1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); reorder(i, i + 1); }
  };
  /** Mientras se arrastra: la fila sigue al dedo y las de en medio se corren su alto. */
  const shift = (i: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (i === drag.from) return { transform: `translateY(${drag.dy}px)`, transition: 'none' };
    const h = drag.heights[drag.from] + 8;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return { transform: `translateY(${-h}px)` };
    if (drag.from > drag.to && i < drag.from && i >= drag.to) return { transform: `translateY(${h}px)` };
    return { transform: 'translateY(0)' };
  };

  const composed = ev.composition?.enabled;
  const legacyContent = <>
      {!composed && <h3 className="ew-outline-title">La página, de arriba a abajo</h3>}
      <ul className="ew-rows" aria-label="Secciones de la página">
        <Row icon="generos" label="Cinta de géneros" off={!ev.marquee} onOpen={() => open('generos')} summary={ev.genres.join(' · ') || 'Sin géneros'}
          tools={<span className="ew-row-tools"><Eye on={ev.marquee} name="Cinta de géneros" onChange={(marquee) => update((e) => ({ ...e, marquee }))} /><span className="ew-handle-spacer" aria-hidden /></span>} />
        {!composed && fixed.map((s) => (
          <Row key={s.id} icon={s.id} label={NODES[s.id].label} onOpen={() => open(s.id)} summary={sectionText(ev, brand, s.id)}
            tools={<span className="ew-row-tools"><span className="ew-handle-spacer" aria-hidden /><span className="ew-fixed" title="Fija: sin esta sección no se puede comprar"><Icon name="lock" size={16} /><span className="sr-only">Fija</span></span></span>} />
        ))}
      </ul>
      {composed ? <ul className="ew-rows" aria-label="Datos vinculados">
        {[...fixed, ...movable].map((s) => <Row key={s.id} icon={s.id} label={NODES[s.id].label} onOpen={() => open(s.id)} summary={sectionText(ev, brand, s.id)} />)}
      </ul> : <><ul className="ew-rows ew-rows-movable" aria-label="Secciones que se ordenan" data-dragging={drag ? '' : undefined}>
        {movable.map((s, i) => (
          <Row key={s.id} icon={s.id} label={NODES[s.id].label} off={!s.on} onOpen={() => open(s.id)} rowRef={(el) => { rows.current[i] = el; }}
            dragging={drag?.from === i} style={shift(i)}
            tag={s.id === 'preguntas' ? <span className="ew-tag ew-tag-off">Toda la marca</span> : !s.on ? <span className="ew-tag ew-tag-off">Oculta</span> : undefined}
            summary={sectionText(ev, brand, s.id)}
            tools={<span className="ew-row-tools">
              <Eye on={s.on} name={NODES[s.id].label} onChange={(on) => setOn(s.id, on)} />
              <button type="button" className="ew-handle" aria-label={`Mover ${NODES[s.id].label} (lugar ${i + 1} de ${movable.length}). Arrastrá o usá las flechas arriba y abajo`}
                onPointerDown={down(i)} onPointerMove={moveP} onPointerUp={up} onPointerCancel={() => setDrag(null)} onKeyDown={keys(i)}>
                <Icon name="grip" size={20} />
              </button>
            </span>} />
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">{said}</p>
      <p className="ew-hint mt-1">Arrastrá <Icon name="grip" size={14} className="inline align-[-2px]" /> para cambiar el orden. El ojo muestra u oculta la sección.</p></>}
  </>;
  return (
    <div className="ew-outline">
      <ul className="ew-rows" aria-label="Ajustes generales">
        <Row icon="lienzo" label="Composición visual" onOpen={() => open('lienzo')}
          summary={composed ? 'Diseño activo para esta fecha' : 'Armá tu página con bloques'} />
        <Row icon="estilo" label="Estilo" onOpen={() => open('estilo')} summary={<>{styleSummary(theme)}<span className="ew-row-sub">· {ownStyle ? 'propio de esta fecha' : 'el de la marca'}</span></>} />
        <Row icon="datos" label="Datos de la marca" onOpen={() => open('datos')} tag={<span className="ew-tag ew-tag-off">Toda la marca</span>}
          summary={[brand.instagram && `@${brand.instagram}`, brand.logo ? 'logo propio' : null].filter(Boolean).join(' · ') || brand.contactEmail} />
      </ul>
      {composed && ev.composition ? <>
        <LayoutOutline layout={ev.composition} selected={selected} open={open}
          update={(fn, key) => update((e) => e.composition ? { ...e, composition: fn(e.composition) } : e, key)} />
        <details className="ew-visual-disclosure ew-linked-settings"><summary>Textos, fotos y datos vinculados</summary>{legacyContent}</details>
      </> : legacyContent}
    </div>
  );
}

/** Esquema de "Toda la marca": lo que vale para todas las fechas. */
export function BrandOutline({ brand, open, eventName, goEvent }: { brand: WebBrand; open: (target: string) => void; eventName: string; goEvent: () => void }) {
  const n = brand.faq.filter((f) => !f.hidden).length;
  return (
    <div className="ew-outline">
      <ul className="ew-rows" aria-label="Toda la marca">
        <Row icon="estilo" label="Estilo" onOpen={() => open('estilo')} summary={styleSummary(brand.theme)} />
        <Row icon="datos" label="Datos de la marca" onOpen={() => open('datos')} summary={[brand.instagram && `@${brand.instagram}`, brand.logo ? 'logo propio' : 'la estrella de siempre'].filter(Boolean).join(' · ')} />
        <Row icon="preguntas" label="Preguntas frecuentes" onOpen={() => open('preguntas')} summary={`${n} ${n === 1 ? 'pregunta' : 'preguntas'} en la web`} />
      </ul>
      <div className="ew-aside">
        <p>Las secciones y su orden, los textos y el lineup son de cada fecha.</p>
        <button type="button" className="ew-chip-btn" onClick={goEvent}><Icon name="calendar" size={17} />Editar {eventName}</button>
      </div>
    </div>
  );
}
