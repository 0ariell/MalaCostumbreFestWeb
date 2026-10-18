import { isGateActiveRaw, neutralizePreview } from '../src/lib/domain/gatePreview';

/**
 * Portada: si la web está cerrada (pantalla de espera), la vista previa que se arma al compartir el link
 * (WhatsApp, Instagram, Google) no dice la fecha ni el lugar. Al abrirse la web vuelve sola el texto completo.
 *
 * Solo corre para "/" (ver wrangler.jsonc). Si algo falla (Supabase lento, error, lo que sea), responde la
 * página tal cual está publicada: nunca puede dejar la web caída.
 */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_KEY: string;
  EVENT_ID: string;
}

async function gateIsActive(env: Env): Promise<boolean> {
  const url = `${env.SUPABASE_URL}/rest/v1/events?id=eq.${encodeURIComponent(env.EVENT_ID)}&select=settings`;
  const res = await fetch(url, {
    headers: { apikey: env.SUPABASE_KEY },
    signal: AbortSignal.timeout(1500),
    // Un minuto de caché en Cloudflare: miles de visitas no se traducen en miles de consultas.
    cf: { cacheTtl: 60, cacheEverything: true },
  } as RequestInit);
  if (!res.ok) return false;
  const rows = (await res.json()) as { settings?: Record<string, unknown> }[];
  return isGateActiveRaw(Array.isArray(rows) ? rows[0]?.settings : null);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const asset = await env.ASSETS.fetch(request);
    try {
      const type = asset.headers.get('content-type') || '';
      if (request.method !== 'GET' || !asset.ok || !type.includes('text/html')) return asset;
      if (!(await gateIsActive(env))) return asset;
      const html = neutralizePreview(await asset.text());
      const headers = new Headers(asset.headers);
      headers.delete('content-length');
      headers.delete('etag');
      // Esta versión depende de la hora: que ningún caché la guarde más de un minuto.
      headers.set('cache-control', 'public, max-age=0, s-maxage=60');
      return new Response(html, { status: asset.status, headers });
    } catch {
      return asset;
    }
  },
};
