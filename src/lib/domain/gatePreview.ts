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
export function neutralizePreview(html: string): string {
  const title = esc(GATE_PREVIEW.title);
  const description = esc(GATE_PREVIEW.description);
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${description}$2`);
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
export function eventMetadata(ev: Pick<PreviewEvent, 'starts_at' | 'venue'>): { title: string; description: string } {
  const day = parts(ev.starts_at);
  return {
    title: `Mala Costumbre · ${dm(ev.starts_at, '/')} · ${ev.venue}`,
    description: `Mala Costumbre by TTF · ${day.charAt(0).toUpperCase()}${day.slice(1)} en ${ev.venue}. Reggaetón, perreo y bellakeo. Entradas online.`,
  };
}

/** Título, descripción e imagen de la vista previa con la fecha y el lugar de esa noche (y su portada, si tiene). */
export function eventPreview(html: string, ev: PreviewEvent): string {
  const metadata = eventMetadata(ev);
  const title = esc(metadata.title);
  const description = esc(metadata.description);
  const cover = typeof ev.settings?.cover === 'string' && /^https:\/\//.test(ev.settings.cover) ? esc(ev.settings.cover) : null;
  let out = html
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${description}$2`);
  if (cover) out = out.replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/, `$1${cover}$2`);
  return out;
}
