import { brandedPreview, eventPreview, isGateActiveRaw, neutralizePreview, pickPreviewEvent, type MetadataBrand, type PreviewEvent } from '../src/lib/domain/gatePreview';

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
  EVENT_ID: string;
}

async function rows<T>(env: Env, query: string): Promise<T[]> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/events?${query}`, {
    headers: { apikey: env.SUPABASE_KEY },
    signal: AbortSignal.timeout(1500),
    // Un minuto de caché en Cloudflare: miles de visitas no se traducen en miles de consultas.
    cf: { cacheTtl: 60, cacheEverything: true },
  } as RequestInit);
  if (!res.ok) return [];
  const out = await res.json();
  return Array.isArray(out) ? (out as T[]) : [];
}

async function gateIsActive(env: Env): Promise<boolean> {
  const [row] = await rows<{ settings?: Record<string, unknown> }>(env, `id=eq.${encodeURIComponent(env.EVENT_ID)}&select=settings`);
  return isGateActiveRaw(row?.settings ?? null);
}

/** Fechas a la venta que no terminaron (18 h después de empezar), la más próxima primero. */
async function upcoming(env: Env): Promise<PreviewEvent[]> {
  // Redondeado a la hora: la consulta es la misma durante una hora y la caché sirve.
  const since = new Date(Math.floor((Date.now() - 18 * 3600e3) / 3600e3) * 3600e3).toISOString();
  const list = await rows<PreviewEvent>(env, `select=id,starts_at,venue,settings&is_sandbox=eq.false&status=in.(en_venta,agotado,pausada)&starts_at=gt.${since}&order=starts_at.asc`);
  // Las ocultas en la web (¿Qué fecha? → En la web) no se muestran.
  return list.filter((e) => (e.settings as Record<string, unknown> | null)?.web_hidden !== true);
}

async function publishedIdentity(env: Env) {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/web_public`, {
    headers: { apikey: env.SUPABASE_KEY }, signal: AbortSignal.timeout(1500),
    cf: { cacheTtl: 60, cacheEverything: true },
  } as RequestInit);
  if (!response.ok) return undefined;
  const pub = await response.json() as { marca?: { identity?: Partial<MetadataBrand> } };
  return pub?.marca?.identity;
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
      const htmlBody = asset.clone().text();
      const [list, published, source] = await Promise.all([upcoming(env).catch(() => []), publishedIdentity(env).catch(() => undefined), htmlBody]);
      const brand = pageIdentity(source, published, new URL(request.url).origin);
      const ev = pickPreviewEvent(list, new URL(request.url).searchParams.get('fecha'));
      // La pantalla de espera es de cada fecha: manda la de la fecha que se comparte (sin fecha, la principal).
      const gate = ev ? isGateActiveRaw(ev.settings ?? null) : await gateIsActive(env);
      let html: string;
      if (gate) html = neutralizePreview(source, brand);
      else if (ev) html = eventPreview(source, ev, brand);
      else if (brand && published) html = brandedPreview(source, brand);
      else return asset;
      const headers = new Headers(asset.headers);
      headers.delete('content-length');
      headers.delete('etag');
      // Esta versión depende de la hora y de la fecha pedida: que ningún caché la guarde más de un minuto.
      headers.set('cache-control', 'public, max-age=0, s-maxage=60');
      return new Response(html, { status: asset.status, headers });
    } catch {
      return asset;
    }
  },
};
