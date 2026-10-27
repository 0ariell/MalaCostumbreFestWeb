/** Usuarios registrados y analíticas de la web (solo dueños): la base arma todo; acá solo se pide. */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import type { Bucket } from '@/lib/domain/insights';
import { parsePeople, type Person } from '@/lib/domain/people';
import { parseSiteAnalytics, type SiteAnalytics } from '@/lib/domain/siteAnalytics';

async function rpc(name: string, body: Record<string, unknown>): Promise<Result<any>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return fail(String(data?.message || 'No se pudo cargar. Probá de nuevo.'));
    return ok(data);
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}

export const audience = {
  async people(): Promise<Result<Person[]>> {
    const r = await rpc('registered_users', { p_event: activeEventId });
    return r.ok ? ok(parsePeople(r.value)) : r;
  },
  async analytics(from: string | null, to: string | null, bucket: Bucket): Promise<Result<SiteAnalytics>> {
    const r = await rpc('site_analytics', { p_event: activeEventId, p_from: from, p_to: to, p_bucket: bucket });
    return r.ok ? ok(parseSiteAnalytics(r.value)) : r;
  },
};
