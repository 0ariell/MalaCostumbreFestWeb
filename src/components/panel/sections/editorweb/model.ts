/**
 * Editor de la web: temas armados (punto de partida) y el resumen de cambios que se muestra antes de publicar.
 * Puro (sin React) para poder probarlo.
 */
import { SITE_BRAND, type WebBrand, type WebEvent, type WebTheme } from '@/lib/domain/webContent';

export interface Preset { id: string; label: string; theme: Omit<WebTheme, 'background'> }

/** Temas armados: llenan colores, fuente y botones. El fondo (imagen o video) que ya esté cargado no se toca. */
export const PRESETS: Preset[] = [
  { id: 'mala', label: SITE_BRAND.identity.name || 'Neutro', theme: { bg: SITE_BRAND.theme.bg, primary: SITE_BRAND.theme.primary, accent: SITE_BRAND.theme.accent, titleFont: SITE_BRAND.theme.titleFont, buttonShape: SITE_BRAND.theme.buttonShape } },
  { id: 'neon', label: 'Neón', theme: { bg: '#0a0014', primary: '#b388ff', accent: '#ff4fd8', titleFont: 'unbounded', buttonShape: 'pill' } },
  { id: 'perreo', label: 'Rojo perreo', theme: { bg: '#0d0000', primary: '#ff3b3b', accent: '#ffd23f', titleFont: 'bebas', buttonShape: 'square' } },
  { id: 'atardecer', label: 'Atardecer', theme: { bg: '#1a0b14', primary: '#ffb38a', accent: '#ff5c8a', titleFont: 'syne', buttonShape: 'rounded' } },
  { id: 'hielo', label: 'Hielo', theme: { bg: '#06121a', primary: '#9fe7ff', accent: '#4f8cff', titleFont: 'dela', buttonShape: 'pill' } },
  { id: 'papel', label: 'Papel (claro)', theme: { bg: '#f2f0f7', primary: '#2a1a4a', accent: '#7c3aed', titleFont: 'anton', buttonShape: 'rounded' } },
];

/** ¿El estilo coincide con un tema armado? (para marcarlo como elegido). */
export function presetOf(t: WebTheme): string | null {
  return PRESETS.find((p) => p.theme.bg === t.bg && p.theme.primary === t.primary && p.theme.accent === t.accent && p.theme.titleFont === t.titleFont && p.theme.buttonShape === t.buttonShape)?.id ?? null;
}

const BRAND_LABELS: Record<keyof WebBrand, string> = {
  identity: 'la identidad de marca',
  theme: 'el estilo', logo: 'el logo', instagram: 'el Instagram', contactEmail: 'el mail de contacto', ageNote: 'el aviso de edad', faq: 'las preguntas frecuentes',
};
const EVENT_LABELS: Record<keyof WebEvent, string> = {
  texts: 'los textos', genres: 'los géneros', marquee: 'la cinta de géneros', lineup: 'el lineup', sections: 'las secciones',
  gallery: 'la galería', heroVideo: 'el video de portada', hero: 'la composición de portada', theme: 'los colores de la fecha', composition: 'la composición visual',
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Qué partes cambian respecto de lo publicado ("el lineup", "la galería"…), en el orden del editor. */
export function changedParts(scope: 'marca' | 'fecha', draft: object, published: object): string[] {
  const labels: Record<string, string> = scope === 'marca' ? BRAND_LABELS : EVENT_LABELS;
  const d = draft as Record<string, unknown>;
  const p = published as Record<string, unknown>;
  return Object.keys(labels).filter((k) => !same(d[k], p[k])).map((k) => labels[k]);
}

/** "el lineup, la galería y los textos" */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** Mueve un elemento de una lista (flechas subir/bajar). Fuera de rango: la misma lista. */
export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/** Id corto para un elemento nuevo (artista, pregunta, foto), dentro de lo que acepta el saneado. */
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
