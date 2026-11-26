import { supabaseUrl } from '@/config/supabase';
import { normalizedCss, readVisualCss } from './visualCss';

export const BLOCK_NAMES = {
  logo: 'Logo de la fecha', date: 'Fecha y lugar', tagline: 'Frase de portada',
  tickets: 'Venta de entradas y VIP', countdown: 'Cuenta regresiva', details: 'Datos de la noche',
  lineup: 'Lineup', gallery: 'Galería', faq: 'Preguntas frecuentes', map: 'Mapa del lugar',
  heading: 'Título', text: 'Texto', image: 'Imagen', video: 'Video', button: 'Botón',
  notice: 'Aviso de campaña', divider: 'Separador',
  instagram: 'Instagram de la marca', contact: 'Correo de contacto', age: 'Aviso de ingreso',
} as const;
export type BlockKind = keyof typeof BLOCK_NAMES;
export const MAX_SECTIONS = 12;
export const MAX_BLOCKS = 12;
export const DEVICES = ['base', 'tablet', 'desktop'] as const;
export type LayoutDevice = (typeof DEVICES)[number];

export interface LayoutStyle {
  align?: 'left' | 'center' | 'right';
  columns?: 1 | 2 | 3;
  span?: 'one' | 'two' | 'full';
  gap?: number;
  padding?: number;
  width?: number;
  size?: number;
  radius?: number;
  background?: string;
  color?: string;
  visible?: boolean;
  position?: 'flow' | 'free';
  slot?: string;
  x?: number;
  y?: number;
  layer?: number;
  height?: number;
  minHeight?: number;
  weight?: number;
  lineHeight?: number;
  tracking?: number;
  border?: number;
  borderColor?: string;
  opacity?: number;
  rotate?: number;
  shadow?: 'none' | 'soft' | 'strong';
  motion?: 'none' | 'fade' | 'rise' | 'slide' | 'zoom';
  motionTrigger?: 'load' | 'scroll';
  easing?: 'ease' | 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring';
  duration?: number;
  delay?: number;
  css?: string;
}
export type ResponsiveStyle = Partial<Record<LayoutDevice, LayoutStyle>>;
export interface LayoutBlock {
  id: string;
  kind: BlockKind;
  text?: string;
  url?: string;
  alt?: string;
  target?: 'tickets' | 'section' | 'link';
  tone?: 'paper' | 'chrome' | 'outline';
  fit?: 'contain' | 'cover';
  ratio?: 'auto' | 'square' | 'portrait' | 'wide';
  poster?: string;
  deadline?: string;
  styles?: ResponsiveStyle;
}
export interface LayoutSection {
  id: string;
  name: string;
  blocks: LayoutBlock[];
  styles?: ResponsiveStyle;
  backgroundImage?: string;
  overlay?: number;
  starts?: string;
  ends?: string;
}
export interface WebLayout { version: 1; enabled: boolean; sections: LayoutSection[] }

export const hasTickets = (section: LayoutSection) => section.blocks.some((block) => block.kind === 'tickets');
export const sectionAnchor = (id: string) => `seccion-${id}`;
export const sectionTarget = (id: string) => `lienzo.${id}`;
export const blockTarget = (id: string) => `bloque.${id}`;
export const blockName = (block: LayoutBlock) => block.text?.trim().slice(0, 48) || BLOCK_NAMES[block.kind];
export const canHostTickets = (s: LayoutSection) =>
  !s.starts && !s.ends && DEVICES.every((d) => s.styles?.[d]?.visible !== false);
export function styleFor(styles: ResponsiveStyle | undefined, device: LayoutDevice): LayoutStyle {
  return { ...styles?.base, ...(device !== 'base' && styles?.tablet), ...(device === 'desktop' && styles?.desktop) };
}
export function cssFor(styles: ResponsiveStyle | undefined, device: LayoutDevice): Record<string, string> {
  const entries: Record<string, string> = Object.assign({}, ...DEVICES.slice(0, DEVICES.indexOf(device) + 1).map((d) => readVisualCss(styles?.[d]?.css).entries));
  return Object.fromEntries(Object.entries(entries).map(([k, v]) => [k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));
}

export interface CanvasChange {
  id: string; section: string; device: LayoutDevice; x?: number; y?: number; width: number; height?: number; sectionHeight?: number;
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const choice = <T>(v: unknown, options: readonly T[]): T | undefined => options.find((x) => x === v);
const text = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : '';
const color = (v: unknown) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v) ? v.toLowerCase() : undefined;
const number = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(min, Math.min(max, v))) : undefined;

export function layoutUrl(v: unknown): string {
  if (typeof v !== 'string' || v.length > 600) return '';
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 600 ? u.href : '';
  } catch { return ''; }
}

/** La política de recursos de la web admite la carpeta pública y archivos propios. */
export function layoutMedia(v: unknown, kind: 'image' | 'video'): string {
  if (typeof v !== 'string' || v.length > 600) return '';
  const ext = kind === 'image' ? /\.(avif|webp|png|jpe?g)$/i : /\.(mp4|webm)$/i;
  if (/^\/(brand|media|web)\/[\w./-]+$/.test(v) && !v.includes('..') && ext.test(v)) return v;
  const url = layoutUrl(v);
  const storage = `${supabaseUrl}/storage/v1/object/public/web/`;
  if (!url.startsWith(storage)) return '';
  return ext.test(new URL(url).pathname) ? url : '';
}

/** The panel accepts local Buenos Aires time regardless of the editor's device timezone. */
export function campaignTime(v: unknown): string {
  if (typeof v !== 'string' || !/^20\d{2}-\d\d-\d\dT\d\d:\d\d$/.test(v)) return '';
  const ms = Date.parse(`${v}:00-03:00`);
  return Number.isFinite(ms) && new Date(ms - 10800000).toISOString().slice(0, 16) === v ? v : '';
}
export const campaignMs = (value: string) => Date.parse(`${value}:00-03:00`);
export const inCampaign = (s: LayoutSection, now: number) =>
  (!s.starts || campaignMs(s.starts) <= now) && (!s.ends || campaignMs(s.ends) > now);

function stylesOf(value: unknown, required: boolean, section: boolean): ResponsiveStyle | undefined {
  const styles: ResponsiveStyle = {};
  for (const device of DEVICES) {
    const v = obj(obj(value)[device]);
    const page: LayoutStyle = section
      ? { columns: choice(v.columns, [1, 2, 3]), gap: number(v.gap, 0, 80) }
      : { span: choice(v.span, ['one', 'two', 'full']), size: number(v.size, 12, 120) };
    const clean: LayoutStyle = {
      ...page, align: choice(v.align, ['left', 'center', 'right']), padding: number(v.padding, 0, 128),
      width: number(v.width, 2, 100), radius: number(v.radius, 0, 240), background: color(v.background),
      color: color(v.color), visible: !required && typeof v.visible === 'boolean' ? v.visible : undefined,
      position: !section && !required ? choice(v.position, ['flow', 'free']) : undefined,
      slot: !section && !required && typeof v.slot === 'string' && /^[\w-]{1,40}$/.test(v.slot) ? v.slot : undefined,
      x: !section && !required ? number(v.x, 0, 100) : undefined,
      y: !section && !required ? number(v.y, 0, 100) : undefined,
      layer: !section && !required ? number(v.layer, 0, 30) : undefined,
      height: !section ? number(v.height, 12, 1600) : undefined,
      minHeight: number(v.minHeight, 0, 2000),
      weight: number(v.weight, 100, 900), lineHeight: number(v.lineHeight, 75, 300), tracking: number(v.tracking, -8, 32),
      border: number(v.border, 0, 32), borderColor: color(v.borderColor), opacity: !required ? number(v.opacity, 10, 100) : undefined,
      rotate: !required ? number(v.rotate, -180, 180) : undefined, shadow: choice(v.shadow, ['none', 'soft', 'strong']),
      motion: choice(v.motion, ['none', 'fade', 'rise', 'slide', 'zoom']),
      motionTrigger: choice(v.motionTrigger, ['load', 'scroll']),
      easing: choice(v.easing, ['ease', 'linear', 'ease-in', 'ease-out', 'ease-in-out', 'spring']),
      duration: number(v.duration, 80, 2500), delay: number(v.delay, 0, 1500),
      css: !required ? normalizedCss(v.css) || undefined : undefined,
    };
    const fields = Object.entries(clean).filter(([, v]) => v !== undefined);
    if (fields.length) styles[device] = Object.fromEntries(fields);
  }
  return Object.keys(styles).length ? styles : undefined;
}

function uniqueId(value: unknown, ids: Set<string>, prefix: string): string {
  let id = typeof value === 'string' && /^[\w-]{1,40}$/.test(value) ? value : '';
  if (!id || ids.has(id)) {
    let n = ids.size + 1;
    do { id = `${prefix}${n++}`; } while (ids.has(id));
  }
  ids.add(id);
  return id;
}

export function sanitizeWebLayout(value: unknown): WebLayout | undefined {
  const doc = obj(value);
  if (doc.version !== 1 || !Array.isArray(doc.sections)) return undefined;
  const sectionIds = new Set<string>();
  const blockIds = new Set<string>();
  let foundTickets = false;
  const sections: LayoutSection[] = doc.sections.slice(0, MAX_SECTIONS).map((input) => {
    const s = obj(input);
    const id = uniqueId(s.id, sectionIds, 'seccion');
    const blocks: LayoutBlock[] = [];
    for (const inputBlock of Array.isArray(s.blocks) ? s.blocks.slice(0, MAX_BLOCKS) : []) {
      const b = obj(inputBlock);
      const kind = choice(b.kind, Object.keys(BLOCK_NAMES) as BlockKind[]);
      if (!kind || (kind === 'tickets' && foundTickets)) continue;
      if (kind === 'tickets') foundTickets = true;
      const block: LayoutBlock = { id: uniqueId(b.id, blockIds, 'bloque'), kind };
      if (['heading', 'text', 'button', 'notice', 'countdown'].includes(kind)) {
        const copy = text(b.text, kind === 'text' || kind === 'notice' ? 500 : 120);
        if (copy) block.text = copy;
      }
      if (kind === 'image' || kind === 'video' || kind === 'logo') {
        const url = layoutMedia(b.url, kind === 'video' ? 'video' : 'image'), alt = text(b.alt, 160), poster = kind === 'video' ? layoutMedia(b.poster, 'image') : '';
        if (url) block.url = url;
        if (alt) block.alt = alt;
        if (poster) block.poster = poster;
        const fit = choice(b.fit, ['contain', 'cover'] as const), ratio = choice(b.ratio, ['auto', 'square', 'portrait', 'wide'] as const);
        if (fit) block.fit = fit;
        if (ratio) block.ratio = ratio;
      }
      if (kind === 'button') {
        block.target = choice(b.target, ['tickets', 'section', 'link'] as const) ?? 'tickets';
        const url = block.target === 'section' ? (/^[\w-]{1,40}$/.test(text(b.url, 41)) ? text(b.url, 40) : '')
          : block.target === 'link' ? layoutUrl(b.url) : '';
        if (url) block.url = url;
        const tone = choice(b.tone, ['paper', 'chrome', 'outline'] as const);
        if (tone) block.tone = tone;
      }
      if (kind === 'countdown') {
        const deadline = campaignTime(b.deadline);
        if (deadline) block.deadline = deadline;
      }
      const styles = stylesOf(b.styles, kind === 'tickets', false);
      if (styles) block.styles = styles;
      blocks.push(block);
    }
    const required = blocks.some((b) => b.kind === 'tickets');
    const section: LayoutSection = { id, name: text(s.name, 64).trim() || 'Sección', blocks };
    const backgroundImage = layoutMedia(s.backgroundImage, 'image');
    if (backgroundImage) {
      section.backgroundImage = backgroundImage;
      section.overlay = number(s.overlay, 0, 90) ?? 40;
    }
    const styles = stylesOf(s.styles, required, true);
    if (styles) section.styles = styles;
    const starts = required ? '' : campaignTime(s.starts), ends = required ? '' : campaignTime(s.ends);
    if (starts) section.starts = starts;
    if (ends) section.ends = ends;
    return section;
  });
  if (!foundTickets) {
    // Un respaldo antiguo o mal formado conserva una ruta de compra aunque no traiga su bloque.
    const tickets: LayoutBlock = { id: uniqueId('entradas', blockIds, 'bloque'), kind: 'tickets' };
    if (sections.length < MAX_SECTIONS) sections.push({ id: uniqueId('venta', sectionIds, 'seccion'), name: 'Entradas', blocks: [tickets] });
    else {
      const last = sections[sections.length - 1];
      sections[sections.length - 1] = {
        id: last.id, name: last.name, backgroundImage: last.backgroundImage, overlay: last.overlay, blocks: [...last.blocks.slice(0, MAX_BLOCKS - 1), tickets],
        styles: stylesOf(last.styles, true, true),
      };
    }
  }
  return { version: 1, enabled: doc.enabled === true, sections };
}

export function blockHref(block: LayoutBlock, visibleSections: ReadonlySet<string>): string | undefined {
  if (block.target === 'link') return layoutUrl(block.url) || undefined;
  if (block.target === 'section') return block.url && visibleSections.has(block.url) ? `#${sectionAnchor(block.url)}` : undefined;
  return '#entradas';
}

export function layoutTemplate(kind: 'evento' | 'campana'): WebLayout {
  const block = <T extends BlockKind>(kind: T, extra: Omit<LayoutBlock, 'kind' | 'id'> = {}): LayoutBlock => ({ id: kind, kind, ...extra });
  const centered: ResponsiveStyle = { base: { align: 'center', gap: 16, padding: 24 }, desktop: { padding: 48 } };
  const cover: LayoutSection = { id: 'portada', name: 'Portada', styles: centered, blocks: [
    block('logo', { styles: { base: { width: 92 }, tablet: { width: 65 }, desktop: { width: 48 } } }),
    block('date'), block('tagline'), block('button', { text: 'Ver entradas', target: 'tickets' }), block('countdown'),
  ] };
  const sales: LayoutSection = { id: 'venta', name: 'Entradas y VIP', blocks: [block('tickets')] };
  const info: LayoutSection = { id: 'la-noche', name: 'La noche', blocks: [block('details'), block('lineup'), block('faq')] };
  if (kind === 'evento') return { version: 1, enabled: true, sections: [cover, sales, info] };
  const campaign: LayoutSection = {
    id: 'campana', name: 'Campaña', styles: { ...centered, base: { ...centered.base, align: 'left' }, tablet: { columns: 2 } },
    blocks: [block('image'), block('heading'), block('text')],
  };
  return { version: 1, enabled: true, sections: [cover, campaign, sales, info] };
}

/** Mueve después de quitar del origen, para que el índice sea siempre el del resultado. */
export function moveLayoutBlock(layout: WebLayout, id: string, to: string, at: number): WebLayout {
  const source = layout.sections.find((s) => s.blocks.some((b) => b.id === id));
  const destination = layout.sections.find((s) => s.id === to);
  const block = source?.blocks.find((b) => b.id === id);
  if (!source || !destination || !block || (source !== destination && (
    destination.blocks.length >= MAX_BLOCKS || (block.kind === 'tickets' && !canHostTickets(destination))
  ))) return layout;
  if (source === destination && source.blocks[at]?.id === id) return layout;
  return { ...layout, sections: layout.sections.map((s) => {
    if (s !== source && s !== destination) return s;
    const blocks = s.blocks.filter((b) => b.id !== id);
    if (s === destination) blocks.splice(Math.max(0, Math.min(at, blocks.length)), 0, block);
    return { ...s, blocks };
  }) };
}

export function changeCanvasBlock(layout: WebLayout, raw: unknown): WebLayout {
  const input = obj(raw);
  const device = choice(input.device, DEVICES);
  const width = number(input.width, 2, 100);
  const from = layout.sections.find((s) => s.blocks.some((b) => b.id === input.id));
  const block = from?.blocks.find((b) => b.id === input.id);
  const destination = layout.sections.find((s) => s.id === input.section);
  if (!device || width === undefined || !block || !from || !destination || block.kind === 'tickets') return layout;
  const x = number(input.x, 0, 100), y = number(input.y, 0, 100);
  const reposition = x !== undefined && y !== undefined;
  const sectionHeight = reposition ? number(input.sectionHeight, 0, 2000) : undefined;
  const existing = styleFor(block.styles, device);
  if (!reposition && destination.id !== (existing.position === 'free' ? existing.slot || from.id : from.id)) return layout;
  return { ...layout, sections: layout.sections.map((s) => {
    if (s !== from && s !== destination) return s;
    const own = s.styles?.[device];
    const styles = s !== destination || sectionHeight === undefined || sectionHeight <= (styleFor(s.styles, device).minHeight ?? 0)
      ? s.styles : { ...s.styles, [device]: { ...own, minHeight: sectionHeight } };
    return { ...s, styles, blocks: s !== from ? s.blocks : s.blocks.map((b) => b.id !== block.id ? b : {
      ...b, styles: { ...b.styles, [device]: { ...b.styles?.[device], width, ...(reposition ? { position: 'free', slot: destination.id, x, y } : {}),
        ...(number(input.height, 44, 1600) !== undefined ? { height: number(input.height, 44, 1600) } : {}) },
      },
    }) };
  }) };
}
