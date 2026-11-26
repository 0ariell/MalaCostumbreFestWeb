import { contrast, effectiveTheme, themeWarnings, type WebBrand, type WebEvent } from '@/lib/domain/webContent';
import { DEVICES, blockTarget, sectionTarget, styleFor } from '@/lib/domain/webLayout';

const FORMAT = 'mala-costumbre/web';
export const MAX_BACKUP_BYTES = 1024 * 1024;
export const documentFits = (doc: object) => new TextEncoder().encode(JSON.stringify(doc)).byteLength <= 190_000;

function kindOf(scope: string) { return scope === 'marca' ? 'marca' : 'fecha'; }

export function encodeWebBackup(scope: string, doc: WebBrand | WebEvent): string {
  return JSON.stringify({ format: FORMAT, version: 1, kind: kindOf(scope), document: doc }, null, 2);
}

export function readWebBackup(scope: string, raw: string): { ok: true; doc: object } | { ok: false; error: string } {
  let file: unknown;
  try { file = JSON.parse(raw); } catch { return { ok: false, error: 'El archivo no contiene un JSON válido.' }; }
  if (!file || typeof file !== 'object' || !('format' in file) || file.format !== FORMAT || !('version' in file) || file.version !== 1
      || !('document' in file) || !file.document || typeof file.document !== 'object' || Array.isArray(file.document)) {
    return { ok: false, error: 'Elegí un respaldo compatible, exportado desde Editar la web.' };
  }
  if (!('kind' in file) || file.kind !== kindOf(scope)) return { ok: false, error: 'Elegí un respaldo del mismo alcance: marca o fecha.' };
  return { ok: true, doc: file.document };
}

export function publicationWarnings(brand: WebBrand, event: WebEvent, scope: 'marca' | 'fecha') {
  const theme = scope === 'marca' ? brand.theme : effectiveTheme(brand, event);
  const warnings = themeWarnings(theme).map((text) => ({ target: 'estilo.colores', text }));
  if (scope !== 'fecha') return warnings;
  const layout = event.composition?.enabled ? event.composition : null;
  const galleryShown = layout ? layout.sections.some((s) => s.blocks.some((b) => b.kind === 'gallery')) : event.sections.some((s) => s.id === 'galeria' && s.on);
  if (galleryShown) {
    const count = event.gallery.filter((photo) => !photo.alt.trim()).length;
    if (count) warnings.push({ target: 'galeria', text: count === 1 ? 'Hay una foto sin descripción accesible.' : `Hay ${count} fotos sin descripción accesible.` });
    if (!event.gallery.length) warnings.push({ target: 'galeria', text: 'La galería está activada, pero todavía no tiene fotos.' });
  }
  if (!layout) return warnings;
  const sections = new Set(layout.sections.map((s) => s.id));
  const lowContrast = (color: string | undefined, background: string) => !!color && contrast(color, background) < 4.5;
  for (const s of layout.sections) {
    if (s.starts && s.ends && s.starts >= s.ends) warnings.push({ target: sectionTarget(s.id), text: `${s.name}: la hora de cierre tiene que ser posterior a la de inicio.` });
    if (DEVICES.some((d) => {
      const style = styleFor(s.styles, d);
      return style.visible !== false && lowContrast(style.color, style.background ?? theme.bg);
    })) warnings.push({ target: sectionTarget(s.id), text: `${s.name}: el texto puede tener poco contraste en alguna pantalla.` });
    for (const b of s.blocks) {
      const target = blockTarget(b.id);
      if (b.kind === 'image' && b.url && !b.alt?.trim()) warnings.push({ target, text: `${s.name}: hay una imagen sin descripción accesible.` });
      if (b.kind === 'video' && b.url && !b.alt?.trim()) warnings.push({ target, text: `${s.name}: hay un video sin título accesible.` });
      if (b.kind === 'button' && b.text?.trim() && ((b.target === 'link' && !b.url) || (b.target === 'section' && (!b.url || !sections.has(b.url))))) {
        warnings.push({ target, text: `${s.name}: “${b.text}” necesita un destino válido.` });
      }
      if (DEVICES.some((d) => {
        const section = styleFor(s.styles, d), block = styleFor(b.styles, d);
        return section.visible !== false && block.visible !== false && lowContrast(block.color, block.background ?? section.background ?? theme.bg);
      })) warnings.push({ target, text: `${s.name}: hay un bloque con poco contraste en alguna pantalla.` });
    }
  }
  return warnings;
}
