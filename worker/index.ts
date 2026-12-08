import { readPublicHome } from '../src/lib/domain/publicHome';
import { FECHA_PATH, injectBoot, linkFecha, type Boot } from '../src/lib/domain/boot';
import { brandedPreview, eventPreview, isGateActiveRaw, neutralizePreview, type MetadataBrand } from '../src/lib/domain/gatePreview';

/**
 * Portada: la vista previa que se arma al compartir el link (WhatsApp, Instagram, Google).
 *  - Si la web está cerrada (pantalla de espera), no dice la fecha ni el lugar.
 *  - Si no, dice la fecha y el lugar de la noche del link o de la próxima fiesta, con su portada si tiene.
 *
 * Links de fecha (F6.1): `/fecha/27-11` (el día) y `/e/<nombre>` sirven la portada en esa misma dirección (no redirigen)
 * con la fecha ya resuelta en la página; `/?fecha=<id|día|nombre>` sigue andando. Un link de una fecha que ya terminó o
 * no existe lleva a la portada (la próxima fiesta). Así cada fecha se publicita con su propia vista previa y, cuando termina una, pasa sola a la siguiente.
 *
 * Además (F4.4) mete en la página, como JSON, la portada, el catálogo y lo publicado de esa fecha: la web arranca sin
 * pedirlos (ver src/lib/domain/boot.ts). `?ssr=0` no los mete.
 *
 * Solo corre para "/", "/fecha/*" y "/e/*" (ver wrangler.jsonc). Si algo falla (Supabase lento, error, lo que sea), responde la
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

/** Lectura pública corta para meter en la página: si tarda más de 0,8 s o falla, la web la pide sola (undefined = no se mete). */
async function readRpc(env: Env, name: string, eventId: string): Promise<unknown> {
  try {
    const q = new URLSearchParams({ p_event: eventId });
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}?${q}`, { headers: { apikey: env.SUPABASE_KEY }, signal: AbortSignal.timeout(800) });
    return r.ok ? await r.json() : undefined;
  } catch { return undefined; }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    let path = url.pathname;
    try { path = decodeURIComponent(path); } catch { /* ruta rara */ }
    const isLink = FECHA_PATH.test(path);
    // Un link de fecha sirve la portada (el mismo HTML que "/") en su propia dirección.
    const asset = await env.ASSETS.fetch(isLink ? new Request(new URL(`/${url.search}`, url), request) : request);
    try {
      const type = asset.headers.get('content-type') || '';
      if (request.method !== 'GET' || !asset.ok || !type.includes('text/html')) return asset;
      const params = url.searchParams;
      const fecha = linkFecha(url.pathname, url.search);
      const [home, source] = await Promise.all([
        readPublicHome(env.SUPABASE_URL, env.SUPABASE_KEY, fecha),
        asset.clone().text(),
      ]);
      // Con la pantalla de espera no se mete nada: la página no tiene que decir la fecha ni el lugar.
      const gated = !!home.event && isGateActiveRaw(home.event.settings, Date.parse(home.server_now));
      const withBoot = params.get('ssr') !== '0' && !gated;
      const [catalog, publishedWeb] = withBoot && home.event
        ? await Promise.all([readRpc(env, 'ticket_catalog', home.event.id), readRpc(env, 'web_public', home.event.id)])
        : [undefined, undefined];
      const published = (home.brand as { identity?: Partial<MetadataBrand> } | null)?.identity;
      const brand = pageIdentity(source, published, new URL(request.url).origin);
      const ev = home.event;
      // Link de una fecha que terminó o no existe: a la portada (con el resto del link, por ejemplo ?r= de una pública).
      if (isLink && !ev && !params.has('fecha')) return new Response(null, { status: 302, headers: { location: new URL(`/${url.search}`, url).href, 'cache-control': 'no-store' } });
      let html: string;
      if (ev && gated) html = neutralizePreview(source, brand);
      else if (ev) html = eventPreview(source, ev, brand, ev.status === 'en_venta');
      else if (brand) html = brandedPreview(source, brand);
      else html = source;
      if (withBoot) {
        const boot: Boot = { v: 1, fecha, home };
        if (catalog !== undefined) boot.catalog = catalog;
        if (publishedWeb !== undefined) boot.published = publishedWeb;
        html = injectBoot(html, boot);
      } else if (!ev && !brand) return asset;
      const headers = new Headers(asset.headers);
      headers.delete('content-length');
      headers.delete('etag');
      // Esta versión depende de la hora, de la fecha pedida y de lo que queda a la venta: que ningún caché la guarde más
      // de 30 segundos (la web descarta los datos de la página si tienen más de 1 minuto).
      const seconds = ev ? Math.floor((Date.parse(ev.ends_at) - Date.parse(home.server_now)) / 1000) : 30;
      headers.set('cache-control', `public, max-age=0, s-maxage=${Math.max(0, Math.min(30, seconds))}`);
      return new Response(html, { status: asset.status, headers });
    } catch {
      return asset;
    }
  },
};
