import { isSiteGateActive } from './siteGate';

/**
 * Vista previa de la portada (lo que muestran WhatsApp, Instagram y Google al compartir el link).
 * Mientras la web está cerrada no puede decir la fecha ni el lugar; al abrir, vuelve el texto completo
 * que ya está en la página.
 */
export const GATE_PREVIEW = {
  title: 'Mala Costumbre',
  description: 'Mala Costumbre by TTF. Muy pronto.',
} as const;
export interface MetadataBrand { name: string; description: string; shareImage?: string }
export const gateMetadata = (brand: MetadataBrand) => ({
  title: brand.name || 'Próximamente',
  description: brand.name === GATE_PREVIEW.title ? GATE_PREVIEW.description : brand.name ? `${brand.name}. Muy pronto.` : 'Muy pronto.',
});

/** ¿Está activa la pantalla de espera? `settings` es el JSON crudo de la base (site_gate_enabled / site_gate_until). */
export function isGateActiveRaw(settings: Record<string, unknown> | null | undefined, now = Date.now()): boolean {
  if (!settings) return false;
  return isSiteGateActive({
    siteGateEnabled: settings.site_gate_enabled === true,
    siteGateUntil: typeof settings.site_gate_until === 'string' ? settings.site_gate_until : undefined,
  }, now);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Cambia título y descripción (comunes y de redes) por la versión sin fecha. No toca nada más del HTML. */
export function neutralizePreview(html: string, brand?: MetadataBrand): string {
  const metadata = brand ? gateMetadata(brand) : GATE_PREVIEW;
  return replaceMetadata(html, metadata, brand?.shareImage);
}

/** Una fecha a la venta, como la devuelve la base (solo lo público). */
export interface PreviewEvent { id: string; starts_at: string; venue: string; settings?: Record<string, unknown> | null }

const TZ = 'America/Argentina/Buenos_Aires';
// El día de la noche: una fiesta de madrugada (antes de las 8) es de la noche anterior.
const night = (iso: string) => new Date(new Date(iso).getTime() - 8 * 3600e3);
const parts = (iso: string) => new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).format(night(iso)).replace(',', '');
const dm = (iso: string, sep: string) => {
  const p = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: TZ }).formatToParts(night(iso));
  return `${p.find((x) => x.type === 'day')?.value}${sep}${p.find((x) => x.type === 'month')?.value}`;
};

/**
 * Varias fechas: qué fecha muestra la vista previa. La del link (`?fecha=<id>` o `?fecha=27-11`) o, si no, la próxima.
 * `list` viene ordenada por fecha y ya sin las fiestas terminadas.
 */
export function pickPreviewEvent(list: PreviewEvent[], fecha: string | null): PreviewEvent | undefined {
  const asked = (fecha ?? '').trim().toLowerCase();
  if (asked) {
    const hit = list.find((e) => e.id === asked || dm(e.starts_at, '-') === asked);
    if (hit) return hit;
  }
  return list[0];
}

/** Texto compartido por el Worker y la pestaña: siempre la noche de la fecha seleccionada. */
export function eventMetadata(ev: Pick<PreviewEvent, 'starts_at' | 'venue'>, brand?: MetadataBrand, selling = true): { title: string; description: string } {
  const day = parts(ev.starts_at);
  const when = `${day.charAt(0).toUpperCase()}${day.slice(1)} en ${ev.venue}.`;
  const name = brand?.name ?? 'Mala Costumbre';
  const description = brand?.description ?? 'Mala Costumbre by TTF. Reggaetón, perreo y bellakeo.';
  return {
    title: [name, dm(ev.starts_at, '/'), ev.venue].filter(Boolean).join(' · '),
    description: `${description ? `${description} ` : ''}${when}${selling ? ' Entradas online.' : ''}`,
  };
}

/** Título, descripción e imagen de la vista previa con la fecha y el lugar de esa noche (y su portada, si tiene). */
export function eventPreview(html: string, ev: PreviewEvent, brand?: MetadataBrand, selling = true): string {
  const metadata = eventMetadata(ev, brand, selling);
  const cover = typeof ev.settings?.cover === 'string' && /^https:\/\//.test(ev.settings.cover) ? ev.settings.cover : undefined;
  return replaceMetadata(html, metadata, cover ?? brand?.shareImage);
}

export const brandedPreview = (html: string, brand: MetadataBrand) =>
  replaceMetadata(html, { title: brand.name || 'Entradas', description: brand.description }, brand.shareImage);

function replaceMetadata(html: string, metadata: { title: string; description: string }, cover?: string): string {
  const title = esc(metadata.title);
  const description = esc(metadata.description);
  let out = html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, (_, a, b) => a + description + b)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, (_, a, b) => a + title + b)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, (_, a, b) => a + description + b);
  if (cover !== undefined) out = out.replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/, (_, a, b) => a + esc(cover) + b);
  return out;
}
