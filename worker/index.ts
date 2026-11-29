import { readPublicHome } from '../src/lib/domain/publicHome';
import { brandedPreview, eventPreview, isGateActiveRaw, neutralizePreview, type MetadataBrand } from '../src/lib/domain/gatePreview';

/**
 * Portada: la vista previa que se arma al compartir el link (WhatsApp, Instagram, Google).
 *  - Si la web está cerrada (pantalla de espera), no dice la fecha ni el lugar.
 *  - Si no, dice la fecha y el lugar de la noche del link (`/fecha/27-11` → `/?fecha=27-11`) o de la próxima fiesta,
 *    con su portada si tiene. Así cada fecha se publicita con su propia vista previa y, cuando termina una, pasa sola a la siguiente.
 *
 * Solo corre para "/" (ver wrangler.jsonc). Si algo falla (Supabase lento, error, lo que sea), responde la
 * página tal cual está publicada: nunca puede dejar la web caída.
 */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_KEY: string;
}

function pageIdentity(html: string, identity: Partial<MetadataBrand> | undefined, origin: string): MetadataBrand | undefined {
  const content = html.match(/<meta\s+name="site-identity"\s+content="([^"]*)"/)?.[1];
  let seed: Partial<MetadataBrand> = {};
  if (content) try { seed = JSON.parse(decodeURIComponent(content)); } catch { /* usa lo publicado */ }
  if (!content && !identity) return undefined;
  const val = (key: keyof MetadataBrand, limit: number) =>
    typeof identity?.[key] === 'string' ? identity[key]!.slice(0, limit) : seed[key] || '';
  const image = val('shareImage', 600);
  let shareImage = '';
  if (image && !image.startsWith('//')) {
    try {
      const parsed = new URL(image, origin);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) shareImage = parsed.href;
    } catch { /* sin imagen de red */ }
  }
  return { name: val('name', 80), description: val('description', 300), shareImage };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const asset = await env.ASSETS.fetch(request);
    try {
      const type = asset.headers.get('content-type') || '';
      if (request.method !== 'GET' || !asset.ok || !type.includes('text/html')) return asset;
      const [home, source] = await Promise.all([
        readPublicHome(env.SUPABASE_URL, env.SUPABASE_KEY, new URL(request.url).searchParams.get('fecha')),
        asset.clone().text(),
      ]);
      const published = (home.brand as { identity?: Partial<MetadataBrand> } | null)?.identity;
      const brand = pageIdentity(source, published, new URL(request.url).origin);
      const ev = home.event;
      let html: string;
      if (ev && isGateActiveRaw(ev.settings, Date.parse(home.server_now))) html = neutralizePreview(source, brand);
      else if (ev) html = eventPreview(source, ev, brand, ev.status === 'en_venta');
      else if (brand) html = brandedPreview(source, brand);
      else return asset;
      const headers = new Headers(asset.headers);
      headers.delete('content-length');
      headers.delete('etag');
      // Esta versión depende de la hora y de la fecha pedida: que ningún caché la guarde más de un minuto.
      const seconds = ev ? Math.floor((Date.parse(ev.ends_at) - Date.parse(home.server_now)) / 1000) : 60;
      headers.set('cache-control', `public, max-age=0, s-maxage=${Math.max(0, Math.min(60, seconds))}`);
      return new Response(html, { status: asset.status, headers });
    } catch {
      return asset;
    }
  },
};
