/**
 * Editor de la web: leer y guardar el borrador, publicar, descartar, volver a una versión y subir fotos/videos.
 * La base decide quién puede (solo dueños; ver supabase/migrations/20261122212320_editor_web.sql).
 * La web pública lee lo publicado con webPublic (sin sesión). Lo que vuelve SIEMPRE pasa por sanitizeBrand/sanitizeEvent.
 */
import { supabaseKey, supabaseUrl } from '@/config/supabase';
import { SITE_CACHE_SCOPE } from '@/config/siteIdentity';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import { shrink } from './events';

/** 'marca' (todas las fechas) o el id de una fecha. */
export type WebScope = 'marca' | string;

export interface WebVersion { id: number; at: string; by: string }
export interface WebEditorState {
  draft: Record<string, unknown> | null;
  published: Record<string, unknown> | null;
  draftAt: string | null;
  publishedAt: string | null;
  versions: WebVersion[];
}
export interface WebPublished { marca: Record<string, unknown> | null; fecha: Record<string, unknown> | null }

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<Result<T>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return fail(String(data?.message || 'No se pudo completar. Probá de nuevo.'));
    return ok(data as T);
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}

const WEB_CACHE = `${SITE_CACHE_SCOPE}mc_web_publicado`;

export const webContent = {
  async get(scope: WebScope): Promise<Result<WebEditorState>> {
    const r = await rpc<{ draft: WebEditorState['draft']; published: WebEditorState['published']; draft_at: string | null; published_at: string | null; versions: WebVersion[] }>('owner_web_get', { p_scope: scope });
    if (!r.ok) return r;
    const d = r.value;
    return ok({ draft: d.draft, published: d.published, draftAt: d.draft_at, publishedAt: d.published_at, versions: d.versions ?? [] });
  },
  save: (scope: WebScope, content: object) => rpc<null>('owner_web_save', { p_scope: scope, p_content: content }),
  publish: (scope: WebScope) => rpc<null>('owner_web_publish', { p_scope: scope }),
  discard: (scope: WebScope) => rpc<null>('owner_web_discard', { p_scope: scope }),
  restore: (version: number) => rpc<Record<string, unknown>>('owner_web_restore', { p_version: version }),

  /** Lo publicado (marca + fecha), para la web. Sin sesión. Guarda una copia para la próxima visita. */
  async published(eventId: string | null): Promise<WebPublished | null> {
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/web_public`, {
        method: 'POST', headers: { apikey: supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: eventId }), signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as WebPublished;
      try { localStorage.setItem(`${WEB_CACHE}:${eventId ?? ''}`, JSON.stringify(data)); } catch { /* sin almacenamiento */ }
      return data;
    } catch { return null; }
  },
  /** La copia de la última visita (al instante, sin red). */
  cachedPublished(eventId: string | null): WebPublished | null {
    try { return JSON.parse(localStorage.getItem(`${WEB_CACHE}:${eventId ?? ''}`) || 'null'); } catch { return null; }
  },

  /**
   * Sube una foto o un video a la carpeta pública "web" y devuelve su dirección.
   * Las fotos se achican en el celular (`maxSide`, WEBP). Videos: MP4/WEBM hasta 25 MB.
   */
  async upload(original: File, maxSide = 1600): Promise<Result<string>> {
    const isImage = /^image\/(jpeg|png|webp|avif)$/.test(original.type);
    const isVideo = /^video\/(mp4|webm)$/.test(original.type);
    if (!isImage && !isVideo) return fail('Subí una foto (JPG, PNG, WEBP) o un video (MP4, WEBM).');
    const file = isImage ? await shrink(original, maxSide) : original;
    if (file.size > 25 * 1024 * 1024) return fail(isVideo ? 'El video pesa más de 25 MB. Probá con uno más corto.' : 'La foto pesa demasiado. Probá con una más chica.');
    const token = await auth.accessToken();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    const ext = ({ 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/webm': 'webm' } as Record<string, string>)[file.type] ?? 'bin';
    const path = `${crypto.randomUUID()}.${ext}`;
    try {
      const res = await fetch(`${supabaseUrl}/storage/v1/object/web/${path}`, {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': file.type, 'cache-control': '31536000' },
        body: file, signal: AbortSignal.timeout(180000),
      });
      if (res.status === 401 || res.status === 403) return fail('Solo un dueño puede subir fotos y videos.');
      if (!res.ok) return fail('No se pudo subir el archivo. Probá de nuevo.');
      return ok(`${supabaseUrl}/storage/v1/object/public/web/${path}`);
    } catch { return fail('No hay conexión. Probá de nuevo.'); }
  },
};
