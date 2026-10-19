/** Escaneos de QR (solo dueños): la base anota cada lectura de puerta y barra; acá solo se piden. */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import { parseScanTotals, parseScans, type Scan, type ScanPlace, type ScanTotals } from '@/lib/domain/scans';

export interface ScanFilters { place?: ScanPlace | null; result?: 'validos' | 'invalidos' | null; q?: string; ticket?: string | null; from?: string | null; limit?: number }

export const scans = {
  async overview(f: ScanFilters = {}): Promise<Result<{ rows: Scan[]; totals: ScanTotals }>> {
    const token = await auth.accessToken();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/qr_scans_overview`, {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: activeEventId, p_place: f.place || null, p_result: f.result || null, p_q: f.q?.trim() || null, p_ticket: f.ticket || null, p_from: f.from || null, p_limit: f.limit ?? 200 }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) return fail(String(data?.message || 'No se pudo cargar. Probá de nuevo.'));
      return ok({ rows: parseScans(data?.filas), totals: parseScanTotals(data?.totales) });
    } catch { return fail('No hay conexión. Probá de nuevo.'); }
  },
};
