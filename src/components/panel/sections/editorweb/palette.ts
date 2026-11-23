/**
 * Paletas para "Estilo": sacar colores de una imagen (el flyer o una foto) y armar combinaciones desde un color.
 * Todo en el navegador (canvas), sin subir nada. Cada propuesta sale ya chequeada con `themeWarnings` (que se lea).
 * Las funciones de color y de armado son puras para poder probarlas; `colorsFromImage` es la única que usa el DOM.
 */
import { contrast, themeWarnings, DEFAULT_THEME, type WebTheme } from '@/lib/domain/webContent';

export type Rgb = [number, number, number];
export interface Proposal { id: string; label: string; bg: string; primary: string; accent: string }

const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n));
export const toHex = ([r, g, b]: Rgb) => `#${[r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
export const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** HSL con h en grados y s, l entre 0 y 1. */
export function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function fromHsl(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360; s = clamp(s); l = clamp(l);
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/**
 * Los colores principales de una imagen (píxeles RGBA): agrupa por tono parecido (4 bits por canal), ordena por cuánto
 * aparecen y se queda con `count` bien distintos entre sí. Ignora lo transparente.
 */
export function extractPalette(data: ArrayLike<number>, count = 6): string[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const k = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    k.n++; k.r += r; k.g += g; k.b += b;
    buckets.set(key, k);
  }
  const sorted = [...buckets.values()].sort((x, y) => y.n - x.n).map((k) => [k.r / k.n, k.g / k.n, k.b / k.n] as Rgb);
  const out: Rgb[] = [];
  const far = (c: Rgb, min: number) => out.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) >= min);
  for (const min of [64, 40, 20]) {
    for (const c of sorted) { if (out.length >= count) break; if (far(c, min)) out.push(c); }
    if (out.length >= count) break;
  }
  return out.map(toHex);
}

/** Mueve la luz de un color (sin cambiar el tono) hasta que contraste `min` con el fondo. */
export function readableOn(hex: string, bg: string, min = 3): string {
  if (contrast(hex, bg) >= min) return hex;
  const [h, s, l] = toHsl(hex);
  const up = toHsl(bg)[2] < 0.5;
  for (let i = 1; i <= 25; i++) {
    const c = fromHsl(h, s, up ? l + i * 0.04 : l - i * 0.04);
    if (contrast(c, bg) >= min) return c;
  }
  return up ? '#ffffff' : '#000000';
}

const sat = (hex: string) => { const [, s, l] = toHsl(hex); return s * (1 - Math.abs(2 * l - 1)); };
const hueGap = (a: string, b: string) => { const d = Math.abs(toHsl(a)[0] - toHsl(b)[0]) % 360; return d > 180 ? 360 - d : d; };
const ok = (p: Proposal) => themeWarnings({ ...DEFAULT_THEME, bg: p.bg, primary: p.primary, accent: p.accent }).length === 0;
const unique = (list: Proposal[]) => list.filter((p, i) => ok(p) && list.findIndex((q) => q.bg === p.bg && q.primary === p.primary && q.accent === p.accent) === i);

/** Fondo de noche con el tono del color (bien oscuro y poco saturado, para que todo se lea arriba). */
const nightOf = (hex: string) => { const [h, s] = toHsl(hex); return fromHsl(h, Math.min(s, 0.5), 0.06); };
const paperOf = (hex: string) => { const [h, s] = toHsl(hex); return fromHsl(h, Math.min(s, 0.3), 0.94); };

/** Hasta 3 combinaciones de fondo, principal y acento a partir de los colores de una imagen. */
export function proposalsFromColors(colors: string[]): Proposal[] {
  if (!colors.length) return [];
  const byLight = [...colors].sort((a, b) => toHsl(a)[2] - toHsl(b)[2]);
  const vivid = [...colors].sort((a, b) => sat(b) - sat(a));
  const first = vivid[0];
  const second = vivid.find((c) => c !== first && hueGap(c, first) > 30) ?? vivid[1] ?? fromHsl(toHsl(first)[0] + 150, 0.8, 0.6);
  const darkBg = nightOf(byLight[0]);
  const lightBg = paperOf(byLight[byLight.length - 1]);
  return unique([
    { id: 'noche', label: 'Noche', bg: darkBg, primary: readableOn(first, darkBg, 4.5), accent: readableOn(second, darkBg) },
    { id: 'vibrante', label: 'Vibrante', bg: nightOf(first), primary: readableOn(second, nightOf(first), 4.5), accent: readableOn(first, nightOf(first)) },
    { id: 'clara', label: 'Clara', bg: lightBg, primary: readableOn(first, lightBg, 4.5), accent: readableOn(second, lightBg) },
  ]);
}

/** Fondo y acento que combinan con un color elegido (el color queda como principal). */
export function proposalsFromColor(hex: string): Proposal[] {
  const [h, s] = toHsl(hex);
  const night = nightOf(hex);
  const paper = paperOf(hex);
  return unique([
    { id: 'analoga', label: 'Parecidos', bg: night, primary: readableOn(hex, night, 4.5), accent: readableOn(fromHsl(h + 40, Math.max(s, 0.6), 0.6), night) },
    { id: 'complementaria', label: 'Opuestos', bg: night, primary: readableOn(hex, night, 4.5), accent: readableOn(fromHsl(h + 180, Math.max(s, 0.6), 0.6), night) },
    { id: 'clara', label: 'Clara', bg: paper, primary: readableOn(hex, paper, 4.5), accent: readableOn(fromHsl(h + 180, Math.max(s, 0.6), 0.45), paper) },
  ]);
}

export const applyProposal = (t: WebTheme, p: Proposal): WebTheme => ({ ...t, bg: p.bg, primary: p.primary, accent: p.accent });

/**
 * Lee una imagen (dirección o archivo elegido) en un canvas chico y devuelve sus colores principales.
 * Falla en palabras si el navegador no deja leerla (por ejemplo, una imagen de otro sitio sin permiso).
 */
export async function colorsFromImage(src: string | Blob, count = 6): Promise<string[]> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const side = 64;
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return extractPalette(ctx.getImageData(0, 0, canvas.width, canvas.height).data, count);
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
}
