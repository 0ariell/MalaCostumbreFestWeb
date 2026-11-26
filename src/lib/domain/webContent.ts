/**
 * Editor de la web (Panel → Entradas y web → Editar la web). Contrato común entre el editor y la web pública.
 *
 * Dos alcances, guardados en la tabla web_content (ver supabase/migrations/20261122212320_editor_web.sql):
 * - "marca": lo de Mala Costumbre para todas las fechas (estilo base, logo, preguntas, Instagram, mail, avisos).
 * - cada fecha (por id): lineup, frase, géneros, textos de mesas/VIP, secciones, galería, video y colores propios.
 *
 * Todo campo es opcional en la base: lo que falta sale de los valores por defecto (la web de hoy), así que con la
 * base vacía la web se ve exactamente igual que antes. Lo que llega de la base pasa SIEMPRE por sanitizeBrand /
 * sanitizeEvent antes de usarse (colores hex, fuentes de la lista, links https o de nuestra carpeta "web", largos topeados).
 */
import { EVENT_CONTENT } from '@/config/event';
import { EMPTY_IDENTITY, SITE_COLORS, SITE_SEED, type SiteIdentity } from '@/config/siteIdentity';
import { layoutMedia, sanitizeWebLayout, type WebLayout } from './webLayout';
import { normalizedCss } from './visualCss';

// ─── Estilo ───────────────────────────────────────────────────────────────────

/** Fuentes de títulos permitidas (archivos propios en public/fonts: la seguridad de la web no deja cargar fuentes de afuera). */
export const TITLE_FONTS = [
  { id: 'archivo', label: 'Archivo angosto (la de siempre)' },
  { id: 'anton', label: 'Anton' },
  { id: 'bebas', label: 'Bebas Neue' },
  { id: 'unbounded', label: 'Unbounded' },
  { id: 'syne', label: 'Syne' },
  { id: 'dela', label: 'Dela Gothic One' },
] as const;
export type TitleFont = (typeof TITLE_FONTS)[number]['id'];

export type ButtonShape = 'pill' | 'rounded' | 'square';
export type BackgroundKind = 'color' | 'image' | 'video';

/**
 * Punto de enfoque de una foto o video (en %, 0–100): qué parte queda a la vista cuando la imagen se recorta.
 * Opcional: sin `focal` la web usa el centro (50 % 50 %), igual que siempre. La web lo aplica con `object-position`.
 */
export interface Focal { x: number; y: number }

export interface WebTheme {
  /** Color de fondo de la web. */
  bg: string;
  /** Color principal (botones, cinta de géneros, detalles). Hoy: el cromo del logo. */
  primary: string;
  /** Acento (lo que destaca: "Quedan N", destacados del lineup). */
  accent: string;
  titleFont: TitleFont;
  buttonShape: ButtonShape;
  background: {
    kind: BackgroundKind; url: string; /** 0–80: cuánto se oscurece la imagen/video para que el texto se lea. */ dim: number;
    /** Centro de la foto o el video de fondo (opcional). */
    focal?: Focal;
  };
}

// ─── Marca ────────────────────────────────────────────────────────────────────

export interface FaqItem { id: string; q: string; a: string; hidden?: boolean }

export interface WebBrand {
  identity: SiteIdentity;
  theme: WebTheme;
  /** Logo (imagen subida). Vacío = la estrella y "Mala Costumbre" de siempre. */
  logo: string;
  instagram: string;
  contactEmail: string;
  /** Aviso del pie y de la sección "La noche". */
  ageNote: string;
  faq: FaqItem[];
}

// ─── Fecha ────────────────────────────────────────────────────────────────────

export interface Artist {
  id: string;
  name: string;
  /** Ej. "3 sets distintos en la noche". */
  role: string;
  /** Ej. "02:00 – 03:30". */
  time: string;
  instagram: string;
  photo: string;
  /** Centro de la foto (opcional). */
  focal?: Focal;
  featured: boolean;
  hidden: boolean;
}

export interface GalleryItem { id: string; url: string; alt: string }

/** Secciones de la web de una fecha, en el orden en que se muestran. */
export const SECTION_IDS = ['portada', 'entradas', 'vip', 'lineup', 'noche', 'galeria', 'preguntas'] as const;
export type SectionId = (typeof SECTION_IDS)[number];
export const SECTION_LABELS: Record<SectionId, string> = {
  portada: 'Portada', entradas: 'Entradas', vip: 'Mesas y VIP', lineup: 'Lineup', noche: 'La noche (datos)', galeria: 'Galería de fotos', preguntas: 'Preguntas frecuentes',
};
/** Las que no se pueden apagar ni mover (sin ellas no se puede comprar). */
export const FIXED_SECTIONS: readonly SectionId[] = ['portada', 'entradas'];

export interface SectionSetting { id: SectionId; on: boolean }

export interface WebEventTexts {
  /** Frase de la portada. */
  tagline: string;
  /** Cartel de urgencia cuando la primera tanda se agotó. */
  firstBatchGone: string;
  vipTitle: string;
  vipSubtitle: string;
  vipTablesSoldOut: string;
  vipAllSoldOutTitle: string;
  vipAllSoldOutBody: string;
  vipOnlyVouchersLeft: string;
  /** Horario de puertas ("Horario a confirmar" si no hay). */
  doors: string;
}

export interface WebHero {
  logo?: string;
  logoSize?: 'compact' | 'large';
  mobileOrder?: 'action-first';
  hideCountdown?: true;
}

export interface WebEvent {
  texts: WebEventTexts;
  genres: string[];
  /** Cinta de géneros arriba de todo. */
  marquee: boolean;
  lineup: Artist[];
  sections: SectionSetting[];
  gallery: GalleryItem[];
  /** Video corto arriba de todo en vez de la portada fija. Vacío = portada. */
  heroVideo: string;
  /** Cambios opcionales de la portada. Un documento anterior mantiene el diseño base. */
  hero?: WebHero;
  composition?: WebLayout;
  /** Colores propios de esta fecha (pisan los de la marca). null = usa los de la marca. */
  theme: Partial<WebTheme> | null;
}

// ─── Valores por defecto: la web de hoy ───────────────────────────────────────

export const DEFAULT_THEME: WebTheme = {
  bg: '#000000', primary: '#e9e9eb', accent: '#6c6c6f', titleFont: 'archivo', buttonShape: 'pill',
  background: { kind: 'color', url: '', dim: 40 },
};

export const DEFAULT_BRAND: WebBrand = {
  theme: DEFAULT_THEME,
  logo: '',
  identity: EMPTY_IDENTITY,
  instagram: '', contactEmail: '', ageNote: '', faq: [],
};
export const SITE_BRAND: WebBrand = {
  ...DEFAULT_BRAND, theme: { ...DEFAULT_THEME, ...SITE_COLORS }, identity: SITE_SEED.identity, instagram: SITE_SEED.instagram, contactEmail: SITE_SEED.contactEmail,
  ageNote: SITE_SEED.ageNote, faq: SITE_SEED.faq,
};

export const DEFAULT_TEXTS: WebEventTexts = {
  tagline: SITE_SEED.identity.tagline,
  firstBatchGone: 'Ya se fue la primera tanda',
  vipTitle: 'Mesas y VIP',
  vipSubtitle: 'Mesas y vouchers VIP, con consumo incluido',
  vipTablesSoldOut: 'Mesas sold out. Quedan vouchers VIP',
  vipAllSoldOutTitle: 'Se vendieron todas las mesas.',
  vipAllSoldOutBody: 'Gracias a todos los que reservaron. Nos vemos en la pista.',
  vipOnlyVouchersLeft: 'Todavía quedan vouchers VIP.',
  doors: EVENT_CONTENT.doors,
};

export const DEFAULT_SECTIONS: SectionSetting[] = SECTION_IDS.map((id) => ({ id, on: id !== 'galeria' }));

/** Por defecto para una fecha. `legacyLineup`: la fecha de Sucht traía su lineup del código (config/event.ts). */
export function defaultEvent(legacyLineup = false): WebEvent {
  return {
    texts: DEFAULT_TEXTS,
    genres: SITE_SEED.genres,
    marquee: SITE_SEED.genres.length > 0,
    lineup: legacyLineup && SITE_SEED.identity.name
      ? EVENT_CONTENT.lineup.map((a, i) => ({ id: `a${i + 1}`, name: a.name, role: a.role, time: '', instagram: a.instagram, photo: '', featured: false, hidden: false }))
      : [],
    sections: DEFAULT_SECTIONS,
    gallery: [],
    heroVideo: '',
    theme: null,
  };
}

// ─── Saneado: lo que viene de la base nunca se usa sin pasar por acá ──────────

const HEX = /^#[0-9a-f]{6}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, fallback: string, max = 300) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const color = (v: unknown, fallback: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback);
const id = (v: unknown, i: number, p: string) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : `${p}${i + 1}`);

/** Punto de enfoque: x e y entre 0 y 100 (redondeados). Cualquier otra cosa = sin enfoque (el centro de siempre). */
export function sanitizeFocal(v: unknown): Focal | undefined {
  if (!isObj(v)) return undefined;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(100, Math.round(x))) : null);
  const x = n(v.x), y = n(v.y);
  return x === null || y === null ? undefined : { x, y };
}
/** `object-position` para un punto de enfoque (vacío = el centro, el valor por defecto del navegador). */
export const focalPosition = (f: Focal | undefined) => (f ? `${f.x}% ${f.y}%` : undefined);
/** Agrega `focal` a un objeto solo si es válido: sin enfoque el contenido queda idéntico al de antes. */
const withFocal = <T extends object>(o: T, raw: unknown): T => { const f = sanitizeFocal(raw); return f ? { ...o, focal: f } : o; };

/** Solo links https (fotos/videos subidos a nuestra carpeta o páginas externas). Nada de javascript:, data:, http:. */
export function safeUrl(v: unknown): string {
  if (typeof v !== 'string' || v.length > 600) return '';
  try { const u = new URL(v); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
}
/** Usuario de Instagram sin @ ni link. */
export function cleanInstagram(v: unknown, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  const m = v.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0];
  return /^[\w.]{1,30}$/.test(m) ? m : '';
}

function sanitizeTheme(v: unknown, base: WebTheme): WebTheme {
  const t = isObj(v) ? v : {};
  const bgIn = isObj(t.background) ? t.background : {};
  const kind = (['color', 'image', 'video'] as const).includes(bgIn.kind as BackgroundKind) ? (bgIn.kind as BackgroundKind) : base.background.kind;
  const url = 'url' in bgIn ? safeUrl(bgIn.url) : base.background.url;
  const dim = typeof bgIn.dim === 'number' && Number.isFinite(bgIn.dim) ? Math.max(0, Math.min(80, Math.round(bgIn.dim))) : base.background.dim;
  return {
    bg: color(t.bg, base.bg),
    primary: color(t.primary, base.primary),
    accent: color(t.accent, base.accent),
    titleFont: TITLE_FONTS.some((f) => f.id === t.titleFont) ? (t.titleFont as TitleFont) : base.titleFont,
    buttonShape: (['pill', 'rounded', 'square'] as const).includes(t.buttonShape as ButtonShape) ? (t.buttonShape as ButtonShape) : base.buttonShape,
    background: withFocal({ kind: kind !== 'color' && !url ? 'color' : kind, url, dim }, 'focal' in bgIn ? bgIn.focal : base.background.focal),
  };
}

export function sanitizeBrand(v: unknown, d: WebBrand = DEFAULT_BRAND): WebBrand {
  const b = isObj(v) ? v : {};
  const raw = isObj(b.identity) ? b.identity : {};
  const base = d.identity;
  const media = (key: 'coverLogo' | 'loadingLogo' | 'shareImage' | 'favicon') => {
    if (!(key in raw)) return base[key];
    if (raw[key] === base[key]) return base[key];
    return layoutMedia(raw[key], 'image');
  };
  return {
    theme: sanitizeTheme(b.theme, d.theme),
    identity: {
      name: str(raw.name, base.name, 80), tagline: str(raw.tagline, base.tagline, 160),
      description: str(raw.description, base.description, 300), footer: str(raw.footer, base.footer, 300),
      coverLogo: media('coverLogo'), loadingLogo: media('loadingLogo'), shareImage: media('shareImage'), favicon: media('favicon'),
      showMark: bool(raw.showMark, base.showMark), showName: bool(raw.showName, base.showName && !safeUrl(b.logo)),
      headerLogoHeight: typeof raw.headerLogoHeight === 'number' && Number.isFinite(raw.headerLogoHeight)
        ? Math.round(Math.min(54, Math.max(16, raw.headerLogoHeight))) : base.headerLogoHeight,
      headerCss: normalizedCss(raw.headerCss), footerCss: normalizedCss(raw.footerCss), accessCss: normalizedCss(raw.accessCss),
    },
    logo: 'logo' in b ? safeUrl(b.logo) : d.logo,
    instagram: 'instagram' in b ? cleanInstagram(b.instagram) : d.instagram,
    contactEmail: b.contactEmail === '' ? '' : typeof b.contactEmail === 'string' && /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(b.contactEmail) ? b.contactEmail : d.contactEmail,
    ageNote: str(b.ageNote, d.ageNote, 120),
    faq: Array.isArray(b.faq)
      ? b.faq.filter(isObj).slice(0, 40).map((f, i) => ({ id: id(f.id, i, 'faq'), q: str(f.q, '', 200), a: str(f.a, '', 1500), hidden: bool(f.hidden, false) })).filter((f) => f.q || f.a)
      : d.faq,
  };
}

export function sanitizeEvent(v: unknown, legacyLineup = false): WebEvent {
  const e = isObj(v) ? v : {};
  const d = defaultEvent(legacyLineup);
  const composition = sanitizeWebLayout(e.composition);
  const rawHero = isObj(e.hero) ? e.hero : {};
  const hero: WebHero = {};
  const logo = safeUrl(rawHero.logo);
  if (logo) hero.logo = logo;
  if (rawHero.logoSize === 'compact' || rawHero.logoSize === 'large') hero.logoSize = rawHero.logoSize;
  if (rawHero.mobileOrder === 'action-first') hero.mobileOrder = rawHero.mobileOrder;
  if (rawHero.hideCountdown === true) hero.hideCountdown = true;
  const tIn = isObj(e.texts) ? e.texts : {};
  const texts = Object.fromEntries(
    (Object.keys(DEFAULT_TEXTS) as (keyof WebEventTexts)[]).map((k) => [k, str(tIn[k], DEFAULT_TEXTS[k], k === 'vipAllSoldOutBody' ? 300 : 160)]),
  ) as unknown as WebEventTexts;
  // Secciones: las conocidas, sin repetir, en el orden guardado; las que falten se agregan al final con su valor por defecto.
  const seen = new Set<SectionId>();
  const sections: SectionSetting[] = [];
  if (Array.isArray(e.sections)) for (const s of e.sections) {
    if (!isObj(s) || !SECTION_IDS.includes(s.id as SectionId) || seen.has(s.id as SectionId)) continue;
    seen.add(s.id as SectionId);
    sections.push({ id: s.id as SectionId, on: FIXED_SECTIONS.includes(s.id as SectionId) ? true : bool(s.on, true) });
  }
  for (const s of DEFAULT_SECTIONS) if (!seen.has(s.id)) sections.push(s);
  // Portada y entradas siempre primero y en ese orden.
  const ordered = [...FIXED_SECTIONS.map((fid) => sections.find((s) => s.id === fid)!), ...sections.filter((s) => !FIXED_SECTIONS.includes(s.id))];
  return {
    texts,
    genres: Array.isArray(e.genres) ? e.genres.filter((g): g is string => typeof g === 'string' && !!g.trim()).slice(0, 12).map((g) => g.trim().slice(0, 40)) : d.genres,
    marquee: bool(e.marquee, d.marquee),
    lineup: Array.isArray(e.lineup)
      ? e.lineup.filter(isObj).slice(0, 40).map((a, i) => withFocal({
          id: id(a.id, i, 'a'), name: str(a.name, '', 80), role: str(a.role, '', 120), time: str(a.time, '', 40),
          instagram: cleanInstagram(a.instagram), photo: safeUrl(a.photo), featured: bool(a.featured, false), hidden: bool(a.hidden, false),
        } as Artist, a.focal)).filter((a) => a.name)
      : d.lineup,
    sections: ordered,
    gallery: Array.isArray(e.gallery)
      ? e.gallery.filter(isObj).slice(0, 30).map((g, i) => ({ id: id(g.id, i, 'g'), url: safeUrl(g.url), alt: str(g.alt, '', 160) })).filter((g) => g.url)
      : d.gallery,
    heroVideo: safeUrl(e.heroVideo),
    ...(Object.keys(hero).length ? { hero } : {}),
    ...(composition ? { composition } : {}),
    theme: isObj(e.theme) ? e.theme as Partial<WebTheme> : null,
  };
}

/** El estilo que se usa para una fecha: el de la marca con lo que la fecha pisa. */
export function effectiveTheme(brand: WebBrand, ev: WebEvent): WebTheme {
  return ev.theme ? sanitizeTheme({ ...brand.theme, ...ev.theme, background: { ...brand.theme.background, ...(isObj(ev.theme.background) ? ev.theme.background : {}) } }, brand.theme) : brand.theme;
}

// ─── Contraste: que el texto siempre se lea ───────────────────────────────────

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** Relación de contraste WCAG entre dos colores hex (1 a 21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** Texto que va arriba de un color: negro o blanco, el que se lea mejor. */
export const inkOn = (hex: string) => (contrast(hex, '#000000') >= contrast(hex, '#ffffff') ? '#000000' : '#ffffff');
/** Avisos para el editor (vacío = todo se lee bien). */
export function themeWarnings(t: WebTheme): string[] {
  const w: string[] = [];
  if (contrast(t.primary, t.bg) < 3) w.push('El color principal casi no se distingue del fondo.');
  if (contrast(t.accent, t.bg) < 3) w.push('El acento casi no se distingue del fondo.');
  if (contrast(t.bg, '#ffffff') < 4.5 && contrast(t.bg, '#000000') < 4.5) w.push('Con ese fondo cuesta leer el texto.');
  return w;
}

/** Variables CSS para aplicar el estilo (la web las pone en <body>). */
export function themeVars(t: WebTheme): Record<string, string> {
  const radius = t.buttonShape === 'pill' ? '999px' : t.buttonShape === 'rounded' ? '14px' : '4px';
  return {
    '--color-bg': t.bg,
    '--color-chrome': t.primary,
    '--color-on-chrome': inkOn(t.primary),
    '--color-violet': t.accent,
    '--color-ink': inkOn(t.bg) === '#000000' ? '#111111' : '#f1edfa',
    '--web-btn-radius': radius,
    '--web-title-font': `var(--font-title-${t.titleFont})`,
  };
}

// ─── Vista previa del editor: protocolo panel ↔ web (postMessage, mismo origen) ─────────────────────────────────
/**
 * La web abierta como `/?fecha=<id>&editor=1` dentro del iframe del panel (y solo así: ver isEditorPreview en webLook.ts).
 * Siempre `postMessage(msg, location.origin)` y, al recibir, se valida `e.origin === location.origin` y la ventana de origen.
 *
 * Web → panel:
 *  - `{ type: 'mc-web-preview-ready' }`: ya escucha; el panel responde con `mc-web-preview`.
 *  - `{ type: 'mc-web-select', target }`: tocaron una sección o un texto; el panel abre esa sección y enfoca el campo.
 *  - `{ type: 'mc-web-edit', target, value }`: editaron un texto ahí mismo (doble clic, solo en la compu; texto plano).
 *  - `{ type: 'mc-web-undo', redo }`: Ctrl/Cmd+Z (o Ctrl+Shift+Z) con el foco adentro de la vista previa.
 * Panel → web:
 *  - `{ type: 'mc-web-preview', marca, fecha, inspect }`: documento a mostrar, saneado como lo publicado. `inspect: false`
 *    deja interactuar con la portada sin seleccionar ajustes. El carrito de esta vista vive solo en memoria.
 *  - `{ type: 'mc-web-focus', target }`: el panel enfocó un campo o abrió una sección; la web va hasta ahí y lo resalta.
 *
 * `target` es una sección (`'lineup'`, `'vip'`…), un campo (`'texts.tagline'`, `'texts.vipTitle'`) o un elemento de una
 * lista (`'lineup.<id>'`). Lo de la marca empieza con `marca.` (`'marca.logo'`, `'marca.ageNote'`); `'generos'` es la cinta.
 * En la web, cada cosa editable lleva `data-edit="<target>"`: las pone src/components/web/editorBridge.ts, que solo se baja
 * en la vista previa del editor (la portada de la gente no carga nada de esto).
 */
export type EditTarget = string;
export const EDIT_TARGET = /^[a-zA-Z]+(\.[\w-]{1,40})?$/;
/** Un target válido (para lo que llega por postMessage). */
export const isEditTarget = (v: unknown): v is EditTarget => typeof v === 'string' && v.length <= 60 && EDIT_TARGET.test(v);
