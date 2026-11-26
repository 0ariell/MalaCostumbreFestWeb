/**
 * Mapa del editor de la web: qué partes tiene (el esquema de la página), qué campo es cada "target" del protocolo con
 * la vista previa (webContent.ts → "Vista previa del editor"), en qué alcance se edita y cómo se busca.
 * Puro, para poder probarlo.
 */
import { SECTION_IDS, type SectionId, type WebEventTexts } from '@/lib/domain/webContent';
import type { IconName } from '@/components/ui/Icon';

/** Cada pantalla de ajustes del editor: las secciones de la página más Estilo, Datos de la marca y la cinta. */
export type NodeId = SectionId | 'estilo' | 'datos' | 'generos' | 'lienzo';

export const NODES: Record<NodeId, { label: string; icon: IconName; /** Dónde se edita. */ scope: 'marca' | 'fecha' | 'ambos' }> = {
  estilo: { label: 'Estilo', icon: 'star', scope: 'ambos' },
  datos: { label: 'Datos de la marca', icon: 'mail', scope: 'marca' },
  generos: { label: 'Cinta de géneros', icon: 'trending', scope: 'fecha' },
  lienzo: { label: 'Composición visual', icon: 'list', scope: 'fecha' },
  portada: { label: 'Portada', icon: 'home', scope: 'fecha' },
  entradas: { label: 'Entradas', icon: 'ticket', scope: 'fecha' },
  vip: { label: 'Mesas y VIP', icon: 'glass', scope: 'fecha' },
  lineup: { label: 'Lineup', icon: 'users', scope: 'fecha' },
  noche: { label: 'La noche', icon: 'calendar', scope: 'fecha' },
  galeria: { label: 'Galería de fotos', icon: 'image', scope: 'fecha' },
  preguntas: { label: 'Preguntas frecuentes', icon: 'list', scope: 'marca' },
};

export interface TextField { key: keyof WebEventTexts; label: string; node: NodeId; max: number; hint?: string }
/** Textos de una fecha: dónde van y su límite (el mismo que acepta el saneado). */
export const TEXT_FIELDS: TextField[] = [
  { key: 'tagline', label: 'Frase de la portada', node: 'portada', max: 160 },
  { key: 'firstBatchGone', label: 'Cartel cuando se agota la primera tanda', node: 'entradas', max: 160, hint: 'Aparece arriba en la portada cuando ya no queda la primera tanda.' },
  { key: 'vipTitle', label: 'Título de la sección', node: 'vip', max: 160 },
  { key: 'vipSubtitle', label: 'Bajada', node: 'vip', max: 160 },
  { key: 'vipTablesSoldOut', label: 'Cuando no quedan mesas pero sí vouchers', node: 'vip', max: 160 },
  { key: 'vipAllSoldOutTitle', label: 'Todo vendido: título', node: 'vip', max: 160 },
  { key: 'vipAllSoldOutBody', label: 'Todo vendido: texto', node: 'vip', max: 300 },
  { key: 'vipOnlyVouchersLeft', label: 'Aviso de vouchers disponibles', node: 'vip', max: 160 },
  { key: 'doors', label: 'Horario de puertas', node: 'noche', max: 160 },
];
export const textLabel = (k: keyof WebEventTexts) => TEXT_FIELDS.find((f) => f.key === k)?.label ?? k;

/** ¿En qué pantalla del editor está un target? ('texts.tagline' → portada, 'lineup.a1' → lineup, 'marca.logo' → datos). */
export function nodeOf(target: string): NodeId | null {
  const [head, field] = target.split('.');
  if (head === 'texts') return TEXT_FIELDS.find((f) => f.key === field)?.node ?? null;
  if (head === 'marca') return 'datos';
  if (head === 'video' || head === 'hero') return 'portada';
  if (head === 'bloque') return 'lienzo';
  if (Object.hasOwn(NODES, head)) return head as NodeId;
  return null;
}

/** Dónde se edita un target: lo de la marca (logo, contacto, preguntas) o lo de la fecha. Estilo: en los dos. */
export function scopeOf(target: string): 'marca' | 'fecha' | 'ambos' {
  const node = nodeOf(target);
  return node ? NODES[node].scope : 'fecha';
}

/** Secciones de la página que se pueden ordenar y apagar (Portada y Entradas son fijas). */
export const PAGE_SECTIONS: readonly SectionId[] = SECTION_IDS;

// ─── Buscar ajuste ────────────────────────────────────────────────────────────

export interface SearchEntry { target: string; label: string; where: string; words: string }
const E = (target: string, label: string, where: string, words = ''): SearchEntry => ({ target, label, where, words });
export const SEARCH: SearchEntry[] = [
  E('estilo.colores', 'Colores', 'Estilo', 'color fondo principal acento paleta tema'),
  E('estilo.paleta', 'Sacar colores del flyer', 'Estilo', 'paleta imagen foto flyer portada colores automaticos'),
  E('estilo.temas', 'Temas armados', 'Estilo', 'tema preset plantilla'),
  E('estilo.letra', 'Letra de los títulos', 'Estilo', 'fuente tipografia letra'),
  E('estilo.botones', 'Forma de los botones', 'Estilo', 'boton redondo recto'),
  E('estilo.fondo', 'Fondo de la web', 'Estilo', 'fondo foto video imagen oscurecido'),
  E('marca.logo', 'Logo', 'Datos de la marca', 'logo imagen estrella'),
  E('marca.name', 'Nombre de la marca', 'Identidad', 'branding identidad encabezado nombre'),
  E('marca.coverLogo', 'Logo de portada', 'Identidad', 'logo portada'),
  E('marca.loadingLogo', 'Logo de carga', 'Identidad', 'logo pantalla de carga'),
  E('marca.favicon', 'Icono de la pestaña', 'Identidad', 'icono favicon pestaña'),
  E('marca.shareImage', 'Imagen para compartir', 'Identidad', 'redes seo social'),
  E('marca.description', 'Descripción para búsquedas y redes', 'Identidad', 'seo descripción compartir'),
  E('marca.footer', 'Texto del pie', 'Identidad', 'pie footer'),
  E('marca.instagram', 'Instagram', 'Datos de la marca', 'ig redes instagram usuario'),
  E('marca.contactEmail', 'Mail de contacto', 'Datos de la marca', 'mail correo email contacto'),
  E('marca.ageNote', 'Aviso de edad', 'Datos de la marca', 'edad mayores dni pie'),
  E('preguntas', 'Preguntas frecuentes', 'Toda la marca', 'faq preguntas respuestas dudas'),
  E('generos', 'Cinta de géneros', 'Arriba de todo', 'generos cinta reggaeton musica marquesina'),
  E('video', 'Video de portada', 'Portada', 'video portada mp4'),
  E('hero', 'Composición de portada', 'Portada', 'logo tamaño comprar boton cuenta regresiva orden celular'),
  E('lienzo', 'Composición visual', 'Página de venta', 'campaña diseño plantilla secciones bloques arrastrar programación responsive'),
  E('lineup', 'Lineup', 'Sección', 'artistas dj line up horarios fotos'),
  E('galeria', 'Galería de fotos', 'Sección', 'fotos galeria imagenes'),
  E('secciones', 'Orden de las secciones', 'Esquema', 'ordenar mover ocultar mostrar secciones'),
  ...TEXT_FIELDS.map((f) => E(`texts.${f.key}`, f.label, NODES[f.node].label, 'texto')),
];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Busca ajustes por palabras (sin tildes ni mayúsculas; todas las palabras tienen que estar). */
export function searchSettings(q: string, limit = 8): SearchEntry[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = SEARCH.map((e) => {
    const label = norm(e.label);
    const hay = `${label} ${norm(e.where)} ${norm(e.words)}`;
    if (!words.every((w) => hay.includes(w))) return null;
    return { e, score: words.reduce((n, w) => n + (label.startsWith(w) ? 3 : label.includes(w) ? 2 : 1), 0) };
  }).filter((x): x is { e: SearchEntry; score: number } => !!x);
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.e);
}
