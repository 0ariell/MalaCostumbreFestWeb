/** Escaneos de QR (solo dueños): la base anota cada lectura de puerta y barra; acá solo se piden. */
import { activeEventId } from '@/config/supabase';
import { rpc as call } from '@/lib/data/client';
import { ok, type Result } from '@/lib/domain/types';
import { parseScanSummary, type Bucket, type ScanSummary } from '@/lib/domain/insights';
import { parseScanTotals, parseScans, type Scan, type ScanPlace, type ScanTotals } from '@/lib/domain/scans';

export interface ScanFilters { place?: ScanPlace | null; result?: 'validos' | 'invalidos' | null; q?: string; ticket?: string | null; from?: string | null; to?: string | null; limit?: number }

const rpc = (name: string, body: Record<string, unknown>, signal?: AbortSignal) =>
  call<any>(name, body, { failMessage: 'No se pudo cargar. Probá de nuevo.', signal });

export const scans = {
  async overview(f: ScanFilters = {}, signal?: AbortSignal): Promise<Result<{ rows: Scan[]; totals: ScanTotals }>> {
    const r = await rpc('qr_scans_overview', { p_event: activeEventId, p_place: f.place || null, p_result: f.result || null, p_q: f.q?.trim() || null, p_ticket: f.ticket || null, p_from: f.from || null, p_to: f.to || null, p_limit: f.limit ?? 200 }, signal);
    return r.ok ? ok({ rows: parseScans(r.value?.filas), totals: parseScanTotals(r.value?.totales) }) : r;
  },
  /** Asistencia, ingresos por intervalo, por puerta, por quién escanea, motivos y barra. */
  async summary(from: string | null, to: string | null, bucket: Bucket, signal?: AbortSignal): Promise<Result<ScanSummary>> {
    const r = await rpc('qr_scans_summary', { p_event: activeEventId, p_from: from, p_to: to, p_bucket: bucket }, signal);
    return r.ok ? ok(parseScanSummary(r.value)) : r;
  },
};
