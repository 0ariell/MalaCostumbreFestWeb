/**
 * "Qué cambia": la lista legible de diferencias entre el borrador y lo publicado, para revisar antes de publicar.
 * Cada ítem lleva su `target` (protocolo de la vista previa): tocarlo lleva a ese campo. Puro, para poder probarlo.
 */
import {
  SECTION_LABELS, TITLE_FONTS, type Artist, type FaqItem, type SectionSetting, type WebBrand, type WebEvent, type WebEventTexts, type WebTheme,
} from '@/lib/domain/webContent';
import { textLabel } from './targets';
import { sectionTarget } from '@/lib/domain/webLayout';

export interface Change { target: string; label: string; detail: string }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Texto corto entre comillas (lo largo se corta con "…"). */
export const quote = (s: string, max = 40) => { const t = s.trim(); return t ? `"${t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t}"` : 'vacío'; };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** +2 / −1 / cambió 3 en una lista con ids (lineup, preguntas, fotos). */
function listDiff<T extends { id: string }>(draft: T[], pub: T[], one: string, many: string, nameOf: (x: T) => string): string | null {
  const before = new Map(pub.map((x) => [x.id, x]));
  const after = new Map(draft.map((x) => [x.id, x]));
  const added = draft.filter((x) => !before.has(x.id));
  const removed = pub.filter((x) => !after.has(x.id));
  const edited = draft.filter((x) => before.has(x.id) && !same(x, before.get(x.id)));
  const parts: string[] = [];
  const names = (l: T[]) => (l.length <= 2 ? `: ${l.map((x) => nameOf(x) || 'sin nombre').join(', ')}` : '');
  if (added.length) parts.push(`+${plural(added.length, one, many)}${names(added)}`);
  if (removed.length) parts.push(`−${plural(removed.length, one, many)}${names(removed)}`);
  if (edited.length) parts.push(`cambió ${edited.length === 1 ? `${one} ${nameOf(edited[0]) || ''}`.trim() : plural(edited.length, one, many)}`);
  const keep = draft.filter((x) => before.has(x.id)).map((x) => x.id);
  const was = pub.filter((x) => after.has(x.id)).map((x) => x.id);
  if (!parts.length && !same(keep, was)) parts.push('nuevo orden');
  else if (!same(keep, was)) parts.push('y el orden');
  return parts.length ? parts.join(', ') : null;
}

/** Diferencias de estilo: "principal, acento, letra". */
function themeDiff(a: WebTheme, b: WebTheme): string | null {
  const parts: string[] = [];
  if (a.bg !== b.bg) parts.push('fondo');
  if (a.primary !== b.primary) parts.push('principal');
  if (a.accent !== b.accent) parts.push('acento');
  if (a.titleFont !== b.titleFont) parts.push(`letra: ${TITLE_FONTS.find((f) => f.id === a.titleFont)?.label.replace(/ \(.*\)$/, '') ?? a.titleFont}`);
  if (a.buttonShape !== b.buttonShape) parts.push('forma de los botones');
  if (!same(a.background, b.background)) parts.push(a.background.kind === 'color' ? 'fondo sin foto ni video' : a.background.kind === 'image' ? 'foto de fondo' : 'video de fondo');
  return parts.length ? parts.join(', ') : null;
}

function sectionsDiff(a: SectionSetting[], b: SectionSetting[]): Change[] {
  const out: Change[] = [];
  for (const s of a) {
    const was = b.find((x) => x.id === s.id);
    if (was && was.on !== s.on) out.push({ target: s.id, label: SECTION_LABELS[s.id].replace(/ \(.*\)$/, ''), detail: s.on ? 'vuelve a la web' : 'se oculta' });
  }
  if (!same(a.map((s) => s.id), b.map((s) => s.id))) out.push({ target: 'secciones', label: 'Orden de las secciones', detail: a.filter((s) => s.on).map((s) => SECTION_LABELS[s.id].replace(/ \(.*\)$/, '')).join(' → ') });
  return out;
}

export function describeChanges(scope: 'marca' | 'fecha', draft: WebBrand | WebEvent, published: WebBrand | WebEvent): Change[] {
  const out: Change[] = [];
  if (scope === 'marca') {
    const d = draft as WebBrand, p = published as WebBrand;
    const t = themeDiff(d.theme, p.theme);
    if (t) out.push({ target: 'estilo', label: 'Estilo', detail: t });
    if (!same(d.identity, p.identity)) out.push({ target: 'marca.name', label: 'Identidad de marca', detail: 'cambian sus textos, gráficos o estilos' });
    if (d.logo !== p.logo) out.push({ target: 'marca.logo', label: 'Logo', detail: !d.logo ? 'vuelve la estrella de siempre' : p.logo ? 'logo nuevo' : 'logo propio' });
    if (d.instagram !== p.instagram) out.push({ target: 'marca.instagram', label: 'Instagram', detail: `@${p.instagram || '—'} → @${d.instagram || '—'}` });
    if (d.contactEmail !== p.contactEmail) out.push({ target: 'marca.contactEmail', label: 'Mail de contacto', detail: `${p.contactEmail} → ${d.contactEmail}` });
    if (d.ageNote !== p.ageNote) out.push({ target: 'marca.ageNote', label: 'Aviso de edad', detail: `${quote(p.ageNote)} → ${quote(d.ageNote)}` });
    const f = listDiff<FaqItem>(d.faq, p.faq, 'pregunta', 'preguntas', (x) => quote(x.q, 30));
    if (f) out.push({ target: 'preguntas', label: 'Preguntas frecuentes', detail: f });
    return out;
  }
  const d = draft as WebEvent, p = published as WebEvent;
  for (const k of Object.keys(d.texts) as (keyof WebEventTexts)[]) {
    if (d.texts[k] !== p.texts[k]) out.push({ target: `texts.${k}`, label: textLabel(k), detail: `${quote(p.texts[k])} → ${quote(d.texts[k])}` });
  }
  if (d.heroVideo !== p.heroVideo) out.push({ target: 'video', label: 'Video de portada', detail: !d.heroVideo ? 'se saca' : p.heroVideo ? 'video nuevo' : 'se agrega' });
  if (!same(d.hero, p.hero)) {
    const parts = [d.hero?.logo !== p.hero?.logo && 'logo propio', d.hero?.logoSize !== p.hero?.logoSize && 'tamaño del logo',
      d.hero?.mobileOrder !== p.hero?.mobileOrder && 'posición del botón en celular', d.hero?.hideCountdown !== p.hero?.hideCountdown && 'visibilidad de la cuenta regresiva'];
    out.push({ target: 'hero', label: 'Composición de portada', detail: parts.filter(Boolean).join(', ') });
  }
  if (d.marquee !== p.marquee) out.push({ target: 'generos', label: 'Cinta de géneros', detail: d.marquee ? 'se muestra' : 'se oculta' });
  if (!same(d.genres, p.genres)) {
    const add = d.genres.filter((g) => !p.genres.includes(g));
    const rem = p.genres.filter((g) => !d.genres.includes(g));
    out.push({ target: 'generos', label: 'Géneros', detail: [...add.map((g) => `+${g}`), ...rem.map((g) => `−${g}`)].join(', ') || 'nuevo orden' });
  }
  const l = listDiff<Artist>(d.lineup, p.lineup, 'artista', 'artistas', (x) => x.name);
  if (l) out.push({ target: 'lineup', label: 'Lineup', detail: l });
  out.push(...sectionsDiff(d.sections, p.sections));
  const g = listDiff(d.gallery, p.gallery, 'foto', 'fotos', (x) => x.alt);
  if (g) out.push({ target: 'galeria', label: 'Galería', detail: g });
  if (!same(d.theme, p.theme)) out.push({ target: 'estilo', label: 'Colores de esta fecha', detail: !d.theme ? 'vuelve a los de la marca' : 'cambian para esta fecha' });
  if (!same(d.composition, p.composition)) {
    const active = d.composition?.enabled, before = p.composition?.enabled;
    if (active !== before || !active) out.push({ target: 'lienzo', label: 'Composición visual',
      detail: active ? 'se activa el diseño por bloques' : before ? 'vuelve el diseño clásico' : 'se actualiza el diseño guardado' });
    if (active && d.composition) {
      const previous = p.composition?.sections ?? [];
      for (const s of d.composition.sections) {
        const was = previous.find((old) => old.id === s.id);
        if (!same(was, s)) out.push({ target: sectionTarget(s.id), label: s.name, detail: was ? 'cambian los bloques o sus ajustes' : 'sección nueva' });
      }
      const removed = previous.filter((s) => !d.composition?.sections.some((x) => x.id === s.id));
      if (removed.length) out.push({ target: 'lienzo', label: 'Secciones quitadas', detail: removed.map((s) => s.name).join(', ') });
      if (!same(previous.map((s) => s.id), d.composition.sections.map((s) => s.id))) out.push({ target: 'lienzo', label: 'Orden del diseño', detail: d.composition.sections.map((s) => s.name).join(' → ') });
    }
  }
  return out;
}
