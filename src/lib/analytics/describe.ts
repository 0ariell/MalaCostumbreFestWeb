/**
 * Analíticas de la web: cómo se nombra lo que hace la gente, sin guardar nada privado.
 * Nunca se lee lo que alguien escribe en un campo; solo el nombre del botón o link que tocó y en qué parte estaba.
 */

const clean = (s: string | null | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** El nombre de lo que se tocó: data-track, después aria-label, después el texto visible, y si no, a dónde lleva. */
export function clickLabel(el: Element): string {
  const named = el.getAttribute('data-track') || el.getAttribute('aria-label');
  if (named) return clean(named, 120);
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    const label = el.labels?.[0]?.textContent || el.getAttribute('name') || el.id;
    return clean(label ? `Campo: ${label}` : 'Campo', 120);
  }
  const text = clean(el.textContent, 120);
  if (text) return text;
  const href = el.getAttribute('href');
  return href ? clean(href, 120) : el.tagName.toLowerCase();
}

const SECTION_SELECTOR = '[data-track-section],dialog,[role=dialog],section[aria-label],[role=region][aria-label],nav[aria-label],header,footer,[id]:not(main)';

/** En qué parte de la página estaba lo que se tocó (la más cercana con nombre). */
export function sectionOf(el: Element): string | null {
  const box = el.closest(SECTION_SELECTOR);
  if (!box) return null;
  const name = box.getAttribute('data-track-section') || box.getAttribute('aria-label')
    || (box.tagName === 'HEADER' ? 'Encabezado' : box.tagName === 'FOOTER' ? 'Pie de página' : box.id);
  return clean(name, 80) || null;
}

const HOSTS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)facebook\.com$|(^|\.)fb\.me$/, 'Facebook'], [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)whatsapp\.com$|^wa\.me$/, 'WhatsApp'], [/^t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/, 'X (Twitter)'],
  [/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)youtube\.com$|^youtu\.be$/, 'YouTube'],
  [/(^|\.)mercadopago\.com/, 'Mercado Pago'], [/(^|\.)linktr\.ee$/, 'Linktree'],
];

/** De dónde llegó la visita: link de pública, campaña (utm_source) o la página anterior. Si vino de la misma web, nada. */
export function sourceOf(url: URL, referrer: string): { source: string | null; referrer: string | null } {
  const slug = url.searchParams.get('r');
  const utm = url.searchParams.get('utm_source');
  let host: string | null = null;
  try { host = referrer ? new URL(referrer).hostname.replace(/^www\./, '') : null; } catch { host = null; }
  if (host && host === url.hostname.replace(/^www\./, '')) host = null;
  const named = host ? HOSTS.find(([re]) => re.test(host!))?.[1] ?? host : null;
  const source = slug ? `Link de pública: ${clean(slug, 50)}` : utm ? clean(utm, 80) : null;
  return { source, referrer: named ? clean(named, 120) : null };
}

export function deviceOf(width: number, coarse: boolean): 'celular' | 'tablet' | 'compu' {
  if (width < 768) return 'celular';
  if (width < 1100 && coarse) return 'tablet';
  return 'compu';
}

/** Los escalones de "hasta dónde bajó" que se alcanzaron con este scroll. */
export function scrollSteps(scrolled: number, viewport: number, total: number): number[] {
  if (total <= 0) return [];
  const seen = Math.min(1, (scrolled + viewport) / total);
  return [25, 50, 75, 100].filter((s) => seen >= (s === 100 ? 0.98 : s / 100));
}
