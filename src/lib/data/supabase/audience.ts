/** Usuarios registrados y analíticas de la web (solo dueños): la base arma todo; acá solo se pide. */
import { rpc as call } from '@/lib/data/client';
import { activeEventId } from '@/config/supabase';
import { ok, type Result } from '@/lib/domain/types';
import type { Bucket } from '@/lib/domain/insights';
import { parsePeople, type Person } from '@/lib/domain/people';
import { parseSiteAnalytics, type SiteAnalytics } from '@/lib/domain/siteAnalytics';

const rpc = (name: string, body: Record<string, unknown>) => call<any>(name, body, { failMessage: 'No se pudo cargar. Probá de nuevo.' });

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
