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
