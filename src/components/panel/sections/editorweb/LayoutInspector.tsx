import { useId, useState } from 'react';
import {
  BLOCK_NAMES, MAX_BLOCKS, MAX_SECTIONS, blockName, blockTarget, canHostTickets, hasTickets, layoutMedia, layoutTemplate, layoutUrl, moveLayoutBlock, sectionTarget, styleFor,
  type BlockKind, type LayoutBlock, type LayoutDevice, type LayoutSection, type LayoutStyle, type ResponsiveStyle, type WebLayout,
} from '@/lib/domain/webLayout';
import type { Device } from './Preview';
import { MAX_VISUAL_CSS, readVisualCss } from '@/lib/domain/visualCss';
import type { UpdateLayout } from './LayoutOutline';
import { ColorField, RowTools, TextField, UploadButton } from './parts';
import { move, newId } from './model';
import { EIcon as Icon } from './icons';

type Tab = 'contenido' | 'apariencia';
type Props = {
  layout?: WebLayout; selection?: string; device: Device; onDevice: (device: Device) => void;
  update: UpdateLayout; replace: (layout: WebLayout) => void; open: (target: string) => void;
  ask: (title: string, text: string) => Promise<boolean>;
  animate: (target: string) => void;
};
const CONTENT_SOURCE: Partial<Record<BlockKind, string>> = {
  logo: 'hero', tagline: 'texts.tagline', tickets: 'entradas', details: 'noche', lineup: 'lineup', gallery: 'galeria', faq: 'preguntas',
  instagram: 'marca.instagram', contact: 'marca.contactEmail', age: 'marca.ageNote',
};
const BLOCK_GROUPS = [
  { label: 'Campaña y diseño', keys: ['heading', 'text', 'image', 'video', 'button', 'notice', 'divider'] },
  { label: 'Datos de la fecha', keys: ['logo', 'date', 'tagline', 'countdown', 'details', 'lineup', 'gallery', 'faq', 'map', 'instagram', 'contact', 'age'] },
] as const;
const DEV = { phone: 'base', tablet: 'tablet', desktop: 'desktop' } as const;
const DEV_LABEL = { phone: 'Celular', tablet: 'Tablet', desktop: 'Compu' } as const;

export function LayoutInspector(props: Props) {
  const { layout, selection, update, replace, open } = props;
  const id = selection?.split('.')[1];
  const blockSelected = selection?.startsWith('bloque.');
  const section = id && layout?.enabled ? layout.sections.find((s) => blockSelected ? s.blocks.some((b) => b.id === id) : s.id === id) : undefined;
  if (layout?.enabled && section) return <SelectionInspector key={selection} {...props} layout={layout} section={section}
    block={blockSelected ? section.blocks.find((b) => b.id === id) : undefined} />;

  if (layout?.enabled) return <div className="ew-visual-inspector">
    <p className="ew-hint">Tocá una sección o un bloque del esquema para editarlo. También podés seleccionarlo desde la vista previa.</p>
    <div className="ew-field"><button type="button" className="ew-chip-btn" onClick={() => open(sectionTarget(layout.sections[0].id))}>Editar primera sección</button></div>
    <div className="ew-visual-divider">
      <button type="button" className="ew-link" onClick={() => update((l) => ({ ...l, enabled: false }))}>Volver al diseño clásico</button>
      <p className="ew-hint">Tu composición queda guardada para retomarla cuando quieras.</p>
    </div>
  </div>;

  return <div className="ew-visual-inspector">
    <p className="ew-hint">Componé la página de venta con secciones y bloques. Cada fecha puede tener su propio diseño.</p>
    {layout ? <button type="button" className="ew-chip-btn ew-visual-main" onClick={() => update((l) => ({ ...l, enabled: true }))}>Retomar mi composición</button>
      : <div className="ew-template-list">
        <button type="button" className="ew-template" onClick={() => replace(layoutTemplate('evento'))}>
          <Icon name="ticket" size={21} /><span><strong>Diseño de evento</strong><small>Portada, venta y datos de la noche.</small></span><Icon name="chevron" size={17} />
        </button>
        <button type="button" className="ew-template" onClick={() => replace(layoutTemplate('campana'))}>
          <Icon name="image" size={21} /><span><strong>Diseño de campaña</strong><small>Sumá una promoción con imagen y texto.</small></span><Icon name="chevron" size={17} />
        </button>
      </div>}
    <p className="ew-hint">El cambio queda en el borrador hasta que publiques.</p>
  </div>;
}

function SelectionInspector({ layout, section, block, update, open, ask, device, onDevice, animate }: Props & {
  layout: WebLayout; section: LayoutSection; block?: LayoutBlock;
}) {
  const [tab, setTab] = useState<Tab>('contenido');
  const [kind, setKind] = useState<BlockKind>('heading');
  const tabId = useId();
  const target = block ? blockTarget(block.id) : sectionTarget(section.id);
  const name = block ? blockName(block) : section.name;
  const mandatory = block ? block.kind === 'tickets' : hasTickets(section);
  const patchSection = (values: Partial<LayoutSection>, key?: string) => update((l) => ({
    ...l, sections: l.sections.map((s) => s.id === section.id ? { ...s, ...values } : s),
  }), key && `${target}.${key}`);
  const patchBlock = (values: Partial<LayoutBlock>, key?: string) => update((l) => ({
    ...l, sections: l.sections.map((s) => s.blocks.some((b) => b.id === block?.id)
      ? { ...s, blocks: s.blocks.map((b) => b.id === block?.id ? { ...b, ...values } : b) } : s),
  }), key && `${target}.${key}`);
  const position = block ? section.blocks.findIndex((b) => b.id === block.id) : layout.sections.findIndex((s) => s.id === section.id);
  const reorder = (to: number) => update((l) => block ? moveLayoutBlock(l, block.id, section.id, to)
    : { ...l, sections: move(l.sections, l.sections.findIndex((s) => s.id === section.id), to) });
  function addBlock() {
    const id = newId('b');
    update((l) => ({ ...l, sections: l.sections.map((s) => s.id === section.id && s.blocks.length < MAX_BLOCKS
      ? { ...s, blocks: [...s.blocks, { id, kind, ...(kind === 'button' ? { text: 'Ver entradas', target: 'tickets' as const } : {}) }] } : s) }));
    open(blockTarget(id));
  }
  function duplicate() {
    if (block) {
      const id = newId('b');
      update((l) => ({ ...l, sections: l.sections.map((s) => {
        if (s.id !== section.id || s.blocks.length >= MAX_BLOCKS) return s;
        return { ...s, blocks: [...s.blocks.slice(0, position + 1), { ...block, id }, ...s.blocks.slice(position + 1)] };
      }) }));
      open(blockTarget(id));
      return;
    }
    const id = newId('s');
    const clone = {
      ...section, id, name: `${section.name.slice(0, 58)} copia`,
      blocks: section.blocks.filter((b) => b.kind !== 'tickets').map((b) => ({
        ...b, id: newId('b'), ...(b.kind === 'button' && b.target === 'section' && b.url === section.id ? { url: id } : {}),
      })),
    };
    update((l) => l.sections.length >= MAX_SECTIONS ? l : { ...l, sections: [...l.sections.slice(0, position + 1), clone, ...l.sections.slice(position + 1)] });
    open(sectionTarget(id));
  }
  async function remove() {
    if (mandatory || !(await ask(block ? '¿Quitar el bloque?' : '¿Quitar la sección?', 'El cambio se puede deshacer mientras seguís editando.'))) return;
    update((l) => {
      if (!block) return { ...l, sections: l.sections.filter((s) => s.id !== section.id || hasTickets(s)) };
      return { ...l, sections: l.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => b.id !== block.id) })) };
    });
    open(block ? sectionTarget(section.id) : 'lienzo');
  }
  const styles = block ? block.styles : section.styles;
  const setStyles = (styles: ResponsiveStyle, key?: string) => block ? patchBlock({ styles }, key) : patchSection({ styles }, key);
  const source = block && CONTENT_SOURCE[block.kind];
  const choices = block ? layout.sections.filter((s) => s.id === section.id ||
    (s.blocks.length < MAX_BLOCKS && (block.kind !== 'tickets' || canHostTickets(s)))) : [];
  const invalidSchedule = !!section.starts && !!section.ends && section.ends <= section.starts;

  return <div className="ew-visual-inspector">
    <div className="ew-visual-selection">
      {block && <button type="button" className="ew-link" onClick={() => open(sectionTarget(section.id))}>{section.name}</button>}
      <div className="ew-visual-selection-row">
        <h3>{block ? BLOCK_NAMES[block.kind] : section.name}</h3>
        <RowTools name={name} index={position} count={block ? section.blocks.length : layout.sections.length} onMove={reorder} />
      </div>
    </div>
    <div className="ew-visual-tabs" role="group" aria-label="Ajustes de la selección">
      <button type="button" aria-pressed={tab === 'contenido'} onClick={() => setTab('contenido')}>Contenido</button>
      <button type="button" aria-pressed={tab === 'apariencia'} onClick={() => setTab('apariencia')}>Apariencia</button>
    </div>
    {tab === 'apariencia' ? <StyleFields styles={styles} section={!block} mandatory={mandatory} device={device} onDevice={onDevice} onChange={setStyles}
      onAnimate={() => animate(target)} destinations={layout.sections} home={section.id} />
      : block ? <>
        <BlockFields block={block} sections={layout.sections} patch={patchBlock} />
        {source && <button type="button" className="ew-chip-btn" onClick={() => open(source)}><Icon name="edit" size={16} />{block.kind === 'tickets' ? 'Editar textos de entradas' : 'Editar contenido original'}</button>}
        {block.kind === 'tickets' && <p className="ew-hint">Este bloque usa las entradas y mesas de la fecha. Su sección tiene que estar visible para que se pueda comprar.</p>}
        {block.kind === 'date' && <p className="ew-hint">Usa la fecha y el lugar cargados en <a href="/panel/evento" className="ew-inline-link">Datos del evento</a>.</p>}
        {choices.length > 1 && <label className="ew-visual-field">Mover a otra sección
          <select className="input" value={section.id} onChange={(e) => {
            const id = e.target.value;
            update((l) => moveLayoutBlock(l, block.id, id, MAX_BLOCKS));
          }}>{choices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </label>}
      </> : <>
        <TextField label="Nombre de la sección" target={target} value={section.name} max={64} onChange={(name) => patchSection({ name }, 'name')} />
        <div className="ew-visual-divider">
          <label className="ew-visual-field" htmlFor={tabId}>Bloque para agregar</label>
          <div className="ew-add-block">
            <select id={tabId} className="input" value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
              {BLOCK_GROUPS.map((group) => <optgroup key={group.label} label={group.label}>{group.keys.map((k) => <option key={k} value={k}>{BLOCK_NAMES[k]}</option>)}</optgroup>)}
            </select>
            <button type="button" className="ew-chip-btn" disabled={section.blocks.length >= MAX_BLOCKS} onClick={addBlock}><Icon name="plus" size={16} />Agregar bloque</button>
          </div>
        </div>
        {!mandatory && <details className="ew-visual-disclosure" open={invalidSchedule || undefined}>
          <summary>Programar visibilidad</summary>
          <p className="ew-hint">Hora de Buenos Aires. Si dejás los campos vacíos, se muestra todo el tiempo.</p>
          <label className="ew-visual-field">Mostrar desde<input type="datetime-local" className="input" value={section.starts ?? ''} onChange={(e) => patchSection({ starts: e.target.value || undefined }, 'starts')} /></label>
          <label className="ew-visual-field">Ocultar desde<input type="datetime-local" className="input" value={section.ends ?? ''} aria-invalid={invalidSchedule || undefined}
            onChange={(e) => patchSection({ ends: e.target.value || undefined }, 'ends')} /></label>
          {invalidSchedule && <p className="ew-error" role="alert">La hora de cierre tiene que ser posterior a la de inicio.</p>}
        </details>}
        <details className="ew-visual-disclosure">
          <summary>Imagen de fondo</summary>
          <MediaUrl label="URL de la imagen de fondo" kind="image" value={section.backgroundImage} onChange={(backgroundImage) => patchSection({ backgroundImage }, 'backgroundImage')} />
          {section.backgroundImage && <NumberField label="Oscurecer imagen (%)" value={section.overlay ?? 40} min={0} max={90} onChange={(overlay) => patchSection({ overlay }, 'overlay')} />}
        </details>
      </>}
    <div className="ew-visual-actions">
      {(!block || !mandatory) && <button type="button" className="ew-chip-btn" disabled={block ? section.blocks.length >= MAX_BLOCKS : layout.sections.length >= MAX_SECTIONS}
        onClick={duplicate}>Duplicar {block ? 'bloque' : 'sección'}</button>}
      {!mandatory && <button type="button" className="ew-chip-btn" onClick={() => void remove()}><Icon name="trash" size={16} />Quitar {block ? 'bloque' : 'sección'}</button>}
    </div>
  </div>;
}

function BlockFields({ block, sections, patch }: { block: LayoutBlock; sections: LayoutSection[]; patch: (values: Partial<LayoutBlock>, key?: string) => void }) {
  const target = blockTarget(block.id);
  const copy = (label: string, multiline = false) => <TextField label={label} target={target} value={block.text ?? ''}
    onChange={(text) => patch({ text }, 'text')} multiline={multiline} max={multiline ? 500 : 120} />;
  switch (block.kind) {
    case 'logo': return <>
      <MediaUrl label="Logo propio de este bloque" kind="image" value={block.url} onChange={(url) => patch({ url }, 'url')} />
      <TextField label="Nombre accesible del logo" value={block.alt ?? ''} max={160} onChange={(alt) => patch({ alt }, 'alt')}
        hint="Si dejás el archivo vacío, usa el logo de la fecha o de la marca." />
    </>;
    case 'heading': return copy('Título');
    case 'text': return copy('Texto', true);
    case 'notice': return copy('Texto del aviso', true);
    case 'button': return <>
      {copy('Texto del botón')}
      <label className="ew-visual-field">Acción del botón<select className="input" value={block.target ?? 'tickets'}
        onChange={(e) => patch({ target: e.target.value as LayoutBlock['target'], url: undefined })}>
        <option value="tickets">Ir a entradas</option><option value="section">Ir a una sección</option><option value="link">Abrir un enlace</option>
      </select></label>
      {block.target === 'section' && <label className="ew-visual-field">Sección de destino<select className="input" value={block.url ?? ''} onChange={(e) => patch({ url: e.target.value })}>
        <option value="">Elegí una sección</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>}
      {block.target === 'link' && <LinkField label="Enlace del botón" value={block.url} onChange={(url) => patch({ url }, 'url')} />}
      <label className="ew-visual-field">Estilo del botón<select className="input" value={block.tone ?? 'paper'} onChange={(e) => patch({ tone: e.target.value as LayoutBlock['tone'] })}>
        <option value="paper">Claro</option><option value="chrome">Color de marca</option><option value="outline">Contorno</option>
      </select></label>
    </>;
    case 'image':
    case 'video': return <>
      <MediaUrl label={block.kind === 'image' ? 'URL de imagen' : 'URL del video (MP4 o WebM)'} kind={block.kind} value={block.url} onChange={(url) => patch({ url }, 'url')} />
      <TextField label={block.kind === 'image' ? 'Descripción de la imagen' : 'Título accesible del video'} target={target}
        value={block.alt ?? ''} max={160} onChange={(alt) => patch({ alt }, 'alt')} />
      {block.kind === 'video' && <MediaUrl label="Imagen previa del video" kind="image" value={block.poster} onChange={(poster) => patch({ poster }, 'poster')} />}
      <div className="ew-visual-fields">
        <label className="ew-visual-field">Proporción<select className="input" value={block.ratio ?? 'auto'} onChange={(e) => patch({ ratio: e.target.value as LayoutBlock['ratio'] })}>
          <option value="auto">Original</option><option value="square">Cuadrada</option><option value="portrait">Vertical</option><option value="wide">Panorámica</option>
        </select></label>
        <label className="ew-visual-field">Encuadre<select className="input" value={block.fit ?? 'contain'} onChange={(e) => patch({ fit: e.target.value as LayoutBlock['fit'] })}>
          <option value="contain">Completo</option><option value="cover">Llenar marco</option>
        </select></label>
      </div>
    </>;
    case 'countdown': return <>
      {copy('Texto sobre la cuenta regresiva')}
      <label className="ew-visual-field">Final de la cuenta regresiva<input type="datetime-local" className="input" value={block.deadline ?? ''}
        onChange={(e) => patch({ deadline: e.target.value || undefined }, 'deadline')} /></label>
      <p className="ew-hint">Hora de Buenos Aires. Si queda vacío, cuenta hasta la fecha del evento.</p>
    </>;
    default: return null;
  }
}

function LinkField({ label, value, onChange }: { label: string; value?: string; onChange: (value: string) => void }) {
  return <TextField label={label} value={value ?? ''} max={600} placeholder="https://…" onChange={onChange}
    hint={value && !layoutUrl(value) ? 'Ingresá una URL que empiece con https://.' : undefined} />;
}

function MediaUrl({ label, kind, value, onChange }: { label: string; kind: 'image' | 'video'; value?: string; onChange: (value: string) => void }) {
  return <div className="ew-media-input"><TextField label={label} value={value ?? ''} max={600} placeholder="Enlace de un archivo subido" onChange={onChange}
    hint={value && !layoutMedia(value, kind) ? 'Subí el archivo acá o pegá el enlace de un archivo ya subido al editor.' : undefined} />
    <UploadButton kind={kind} label={kind === 'image' ? 'Subir imagen' : 'Subir video'} onUploaded={onChange} />
    {value && <button type="button" className="ew-link" onClick={() => onChange('')}>Quitar archivo</button>}
  </div>;
}

function NumberField({ label, value, inherited, min, max, onChange }: {
  label: string; value?: number; inherited?: number; min: number; max: number; onChange: (value?: number) => void;
}) {
  return <label className="ew-visual-field">{label}<input type="number" className="input" value={value ?? ''} min={min} max={max}
    placeholder={inherited === undefined ? 'Automático' : `${inherited} heredado`}
    onChange={(e) => onChange(e.target.value ? e.target.valueAsNumber : undefined)}
    onBlur={(e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n) && (n < min || n > max)) onChange(Math.min(max, Math.max(min, n))); }} /></label>;
}

function StyleFields({ styles, section, mandatory, device, onDevice, onChange, onAnimate, destinations, home }: {
  styles?: ResponsiveStyle; section: boolean; mandatory: boolean; device: Device; onDevice: (device: Device) => void;
  onChange: (styles: ResponsiveStyle, key?: string) => void;
  onAnimate: () => void;
  destinations: LayoutSection[]; home: string;
}) {
  const current: LayoutDevice = DEV[device];
  const own = styles?.[current] ?? {};
  const inherited = current === 'base' ? {} : styleFor(styles, current === 'tablet' ? 'base' : 'tablet');
  const patch = <K extends keyof LayoutStyle>(key: K, value: LayoutStyle[K]) =>
    onChange({ ...styles, [current]: { ...own, [key]: value } }, `${current}.${key}`);
  const number = (key: { [K in keyof LayoutStyle]-?: NonNullable<LayoutStyle[K]> extends number ? K : never }[keyof LayoutStyle], label: string, min: number, max: number) =>
    <NumberField label={label} value={own[key]} inherited={inherited[key]} min={min} max={max} onChange={(n) => patch(key, n)} />;
  const color = (key: 'background' | 'color' | 'borderColor', label: string, fallback: string) => <div>
    <ColorField label={label} value={own[key] ?? inherited[key] ?? fallback} onChange={(value) => patch(key, value)} />
    <button type="button" className="ew-link ew-link-sm" disabled={!own[key]} onClick={() => patch(key, undefined)}>Restablecer {label.toLowerCase()}</button>
  </div>;
  const position = own.position ?? inherited.position ?? 'flow';
  const motion = own.motion ?? inherited.motion ?? 'none';
  const raw = readVisualCss(own.css);
  const unsupported = [...raw.invalid, ...Object.entries(raw.entries).filter(([p, v]) => typeof CSS !== 'undefined' && !CSS.supports(p, v)).map(([p]) => p)];
  return <>
    <div className="ew-visual-tabs" role="group" aria-label="Dispositivo de los ajustes">
      {(Object.keys(DEV_LABEL) as Device[]).map((d) => <button type="button" key={d} aria-pressed={device === d} onClick={() => onDevice(d)}>{DEV_LABEL[d]}</button>)}
    </div>
    <p className="ew-hint">{device === 'phone' ? 'Celular es la base. Tablet y compu pueden cambiar cada valor.' : 'Los campos vacíos heredan el valor de la pantalla anterior.'}</p>
    <div className="ew-visual-fields">
      <label className="ew-visual-field">Alineación<select className="input" value={own.align ?? ''}
        onChange={(e) => patch('align', (e.target.value || undefined) as LayoutStyle['align'])}>
        <option value="">Automática</option><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option>
      </select></label>
      {section ? <label className="ew-visual-field">Columnas<select className="input" value={own.columns ?? ''}
        onChange={(e) => patch('columns', e.target.value ? Number(e.target.value) as LayoutStyle['columns'] : undefined)}>
        <option value="">{inherited.columns ? `${inherited.columns} heredadas` : 'Automáticas'}</option>
        <option value="1">Una</option><option value="2">Dos</option><option value="3">Tres</option>
      </select></label> : !mandatory && <label className="ew-visual-field">Ancho en columnas<select className="input" value={own.span ?? ''}
        onChange={(e) => patch('span', (e.target.value || undefined) as LayoutStyle['span'])}>
        <option value="">Automático</option><option value="one">Una</option><option value="two">Dos</option><option value="full">Toda la fila</option>
      </select></label>}
      {number('width', 'Ancho (%)', 2, 100)}
      {number('padding', 'Relleno (px)', 0, 128)}
      {number('radius', 'Redondeado (px)', 0, 240)}
      {section ? number('gap', 'Espacio entre bloques (px)', 0, 80) : number('size', 'Tamaño de texto (px)', 12, 120)}
    </div>
    {!mandatory && !section && <details className="ew-visual-disclosure" open={position === 'free' || undefined}>
      <summary>Posición en la sección</summary>
      <label className="ew-visual-field">Modo<select className="input" value={own.position ?? ''} onChange={(e) => patch('position', (e.target.value || undefined) as LayoutStyle['position'])}>
        <option value="">Heredado</option><option value="flow">En la cuadrícula</option><option value="free">Libre</option>
      </select></label>
      {position === 'free' && <div className="ew-visual-fields">
        {number('x', 'Posición X (%)', 0, 100)}{number('y', 'Posición Y (%)', 0, 100)}{number('layer', 'Capa', 0, 30)}
        <label className="ew-visual-field">Sección en esta pantalla<select className="input" value={own.slot ?? ''} onChange={(e) => patch('slot', e.target.value || undefined)}>
          <option value="">{destinations.find((s) => s.id === (inherited.slot || home))?.name} · heredada</option>
          {destinations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      </div>}
      <p className="ew-hint">Podés arrastrar el bloque en la vista previa o ingresar la posición acá.</p>
    </details>}
    <details className="ew-visual-disclosure">
      <summary>Tamaño y tipografía</summary>
      <div className="ew-visual-fields">
        {number('minHeight', 'Altura mínima (px)', 0, 2000)}{!section && number('height', 'Altura (px)', 12, 1600)}
        {number('weight', 'Grosor de letra', 100, 900)}{number('lineHeight', 'Interlineado (%)', 75, 300)}
        {number('tracking', 'Espacio entre letras (px)', -8, 32)}
      </div>
    </details>
    <div className="ew-visual-fields">{color('color', 'Texto', '#ffffff')}{color('background', 'Fondo', '#120c1c')}</div>
    <details className="ew-visual-disclosure">
      <summary>Borde y efectos</summary>
      <div className="ew-visual-fields">
        {number('border', 'Grosor del borde (px)', 0, 32)}{color('borderColor', 'Color del borde', '#ffffff')}
        {!mandatory && number('opacity', 'Opacidad (%)', 10, 100)}{!mandatory && number('rotate', 'Rotación (°)', -180, 180)}
        <label className="ew-visual-field">Sombra<select className="input" value={own.shadow ?? ''} onChange={(e) => patch('shadow', (e.target.value || undefined) as LayoutStyle['shadow'])}>
          <option value="">Heredada</option><option value="none">Sin sombra</option><option value="soft">Suave</option><option value="strong">Marcada</option>
        </select></label>
      </div>
    </details>
    <details className="ew-visual-disclosure">
      <summary>Animación</summary>
      <div className="ew-visual-fields">
        <label className="ew-visual-field">Efecto<select className="input" value={own.motion ?? ''} onChange={(e) => patch('motion', (e.target.value || undefined) as LayoutStyle['motion'])}>
          <option value="">Heredado</option><option value="none">Ninguno</option><option value="fade">Fundido</option>
          <option value="rise">Sube</option><option value="slide">Desliza</option><option value="zoom">Acerca</option>
        </select></label>
        <label className="ew-visual-field">Inicio<select className="input" value={own.motionTrigger ?? ''} onChange={(e) => patch('motionTrigger', (e.target.value || undefined) as LayoutStyle['motionTrigger'])}>
          <option value="">Heredado</option><option value="load">Al cargar</option><option value="scroll">Al entrar en pantalla</option>
        </select></label>
        {number('duration', 'Duración (ms)', 80, 2500)}{number('delay', 'Espera (ms)', 0, 1500)}
        <label className="ew-visual-field">Curva<select className="input" value={own.easing ?? ''} onChange={(e) => patch('easing', (e.target.value || undefined) as LayoutStyle['easing'])}>
          <option value="">Heredada</option><option value="ease">Suave</option><option value="linear">Lineal</option>
          <option value="ease-in">Acelera</option><option value="ease-out">Frena</option><option value="ease-in-out">Acelera y frena</option><option value="spring">Elástica</option>
        </select></label>
      </div>
      <button type="button" className="ew-chip-btn" disabled={motion === 'none'} onClick={onAnimate}>Probar animación</button>
      <p className="ew-hint">Respeta la preferencia de movimiento del dispositivo.</p>
    </details>
    {!mandatory && <details className="ew-visual-disclosure">
      <summary>CSS personalizado</summary>
      <TextField label="Declaraciones CSS" multiline max={MAX_VISUAL_CSS} value={own.css ?? ''} onChange={(value) => patch('css', value || undefined)}
        placeholder="padding: 18px 30px;\nfont-weight: 750;\nbox-shadow: 0 8px 24px rgb(0 0 0 / 0.25);"
        hint="Escribí propiedades y valores para esta selección. Los controles de arriba tienen prioridad cuando ajustan la misma propiedad." />
      {unsupported.length > 0 && <p className="ew-error">Revisá estas declaraciones: {unsupported.join(', ')}.</p>}
    </details>}
    {!mandatory && <label className="ew-visual-field">Visibilidad<select className="input" value={own.visible === undefined ? '' : String(own.visible)}
      onChange={(e) => patch('visible', e.target.value === '' ? undefined : e.target.value === 'true')}>
      <option value="">{inherited.visible === false ? 'Oculto por herencia' : 'Automática'}</option><option value="true">Mostrar</option><option value="false">Ocultar</option>
    </select></label>}
    <button type="button" className="ew-link" disabled={!styles?.[current]} onClick={() => onChange({ ...styles, [current]: undefined })}>Restablecer ajustes de {DEV_LABEL[device]}</button>
  </>;
}
