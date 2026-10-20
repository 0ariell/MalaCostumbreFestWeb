/** Escaneos de QR (solo dueños): la base anota cada lectura de puerta y barra; acá solo se piden. */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import { parseScanSummary, type Bucket, type ScanSummary } from '@/lib/domain/insights';
import { parseScanTotals, parseScans, type Scan, type ScanPlace, type ScanTotals } from '@/lib/domain/scans';

export interface ScanFilters { place?: ScanPlace | null; result?: 'validos' | 'invalidos' | null; q?: string; ticket?: string | null; from?: string | null; to?: string | null; limit?: number }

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

export const scans = {
  async overview(f: ScanFilters = {}): Promise<Result<{ rows: Scan[]; totals: ScanTotals }>> {
    const r = await rpc('qr_scans_overview', { p_event: activeEventId, p_place: f.place || null, p_result: f.result || null, p_q: f.q?.trim() || null, p_ticket: f.ticket || null, p_from: f.from || null, p_to: f.to || null, p_limit: f.limit ?? 200 });
    return r.ok ? ok({ rows: parseScans(r.value?.filas), totals: parseScanTotals(r.value?.totales) }) : r;
  },
  /** Asistencia, ingresos por intervalo, por puerta, por quién escanea, motivos y barra. */
  async summary(from: string | null, to: string | null, bucket: Bucket): Promise<Result<ScanSummary>> {
    const r = await rpc('qr_scans_summary', { p_event: activeEventId, p_from: from, p_to: to, p_bucket: bucket });
    return r.ok ? ok(parseScanSummary(r.value)) : r;
  },
};
