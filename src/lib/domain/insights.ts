import { EXTRA_TEXT } from './extraText';
import type { ExtraKind } from './types';

/**
 * Resúmenes de Transacciones y de Escaneos: períodos, series por hora y lectura de lo que arma la base.
 * La base cuenta; acá se ordena para mostrar (huecos en cero, pico, porcentajes).
 */
export type Bucket = '15min' | 'hora' | 'dia';
export interface Period { id: string; label: string; short: string; from: string | null; to: string | null; bucket: Bucket }

const H = 36e5;
const STEP: Record<Bucket, number> = { '15min': 15 * 60_000, hora: H, dia: 24 * H };

/**
 * Períodos para elegir. "Noche de la fiesta" va de 3 horas antes del horario de la fiesta a 12 horas después,
 * cada 15 minutos. El resto cuenta hacia atrás desde ahora.
 */
export function periods(eventDate: string | null | undefined, now = Date.now(), kind: 'plata' | 'puerta' = 'plata'): Period[] {
  const iso = (ms: number) => new Date(ms).toISOString();
  const list: Period[] = [];
  const start = eventDate ? new Date(eventDate).getTime() : NaN;
  if (Number.isFinite(start)) list.push({ id: 'fiesta', label: 'Noche de la fiesta', short: 'La fiesta', from: iso(start - 3 * H), to: iso(start + 12 * H), bucket: '15min' });
  if (kind === 'puerta') list.push({ id: '6h', label: 'Últimas 6 horas', short: '6 h', from: iso(now - 6 * H), to: null, bucket: '15min' });
  list.push({ id: '24h', label: 'Últimas 24 horas', short: '24 h', from: iso(now - 24 * H), to: null, bucket: 'hora' });
  list.push({ id: '7d', label: 'Últimos 7 días', short: '7 días', from: iso(now - 7 * 24 * H), to: null, bucket: 'dia' });
  if (kind === 'plata') list.push({ id: '30d', label: 'Últimos 30 días', short: '30 días', from: iso(now - 30 * 24 * H), to: null, bucket: 'dia' });
  list.push({ id: 'todo', label: 'Todo', short: 'Todo', from: null, to: null, bucket: 'dia' });
  return list;
}

/** Período que se abre primero: la noche de la fiesta si estamos en ella (o un rato antes); si no, el que se pida. */
export function defaultPeriod(list: Period[], fallback: string, now = Date.now()): string {
  const f = list.find((p) => p.id === 'fiesta');
  if (f?.from && f.to && now >= new Date(f.from).getTime() && now <= new Date(f.to).getTime()) return 'fiesta';
  return list.some((p) => p.id === fallback) ? fallback : list[0].id;
}

/** Inicio del intervalo en el que cae un momento (en hora de Argentina, igual que la base). */
export function bucketStart(ms: number, bucket: Bucket): number {
  const ar = -3 * H; // Argentina no tiene horario de verano
  if (bucket === 'dia') return Math.floor((ms + ar) / STEP.dia) * STEP.dia - ar;
  return Math.floor(ms / STEP[bucket]) * STEP[bucket];
}

/**
 * Completa los intervalos sin datos con ceros, para que el gráfico no salte horas vacías.
 * Va desde el período elegido (o el primer dato) hasta el final del período (o ahora / el último dato).
 */
export function fillSeries<T extends { t: string }>(points: T[], bucket: Bucket, empty: (t: string) => T, from?: string | null, to?: string | null, now = Date.now()): T[] {
  const byT = new Map(points.map((p) => [new Date(p.t).getTime(), p]));
  const times = [...byT.keys()];
  if (!times.length && !from) return [];
  const first = bucketStart(from ? new Date(from).getTime() : Math.min(...times), bucket);
  // Con fin fijo (la noche de la fiesta) se muestra la noche entera, aunque todavía no haya llegado.
  const endMs = to ? new Date(to).getTime() - 1 : Math.max(now, ...times);
  const last = Math.max(bucketStart(endMs, bucket), times.length ? Math.max(...times) : first);
  const out: T[] = [];
  // Tope de seguridad: nunca más de 400 barras.
  const step = STEP[bucket];
  const start = last - first > 400 * step ? last - 399 * step : first;
  for (let t = start; t <= last; t += step) out.push(byT.get(t) ?? empty(new Date(t).toISOString()));
  return out;
}

const tz = 'America/Argentina/Buenos_Aires';
/** Etiqueta corta de un intervalo: "01:15", "23 h", "vie 20". */
export function bucketLabel(t: string, bucket: Bucket): string {
  const d = new Date(t);
  if (bucket === 'dia') return d.toLocaleDateString('es-AR', { timeZone: tz, weekday: 'short', day: 'numeric' }).replace('.', '');
  return d.toLocaleTimeString('es-AR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
}
/** Etiqueta larga para el detalle al pasar el dedo: "vie 20/11, 01:15 a 01:30". */
export function bucketRange(t: string, bucket: Bucket): string {
  const a = new Date(t);
  const b = new Date(a.getTime() + STEP[bucket]);
  const day = `${a.toLocaleDateString('es-AR', { timeZone: tz, weekday: 'short' }).replace('.', '')} ${a.toLocaleDateString('es-AR', { timeZone: tz, day: '2-digit', month: '2-digit' })}`;
  if (bucket === 'dia') return a.toLocaleDateString('es-AR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' });
  const hm = (d: Date) => d.toLocaleTimeString('es-AR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day}, ${hm(a)} a ${hm(b)}`;
}
export const BUCKET_NOUN: Record<Bucket, string> = { '15min': 'cada 15 minutos', hora: 'por hora', dia: 'por día' };

/** El intervalo con más (para "Pico: 01:15"). Nada si todo está en cero. */
export function peakOf<T extends { t: string }>(points: T[], value: (p: T) => number): T | null {
  let best: T | null = null;
  for (const p of points) if (value(p) > 0 && (!best || value(p) > value(best))) best = p;
  return best;
}

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

// ─── Transacciones ───────────────────────────────────────────────────────────
export interface MoneyPoint { t: string; amount: number; count: number }
export interface Breakdown { name: string; amount: number; count: number; vip?: boolean; voided?: number }
export interface TxSummary {
  gross: number; count: number; fees: number; mpFees: number; refunded: number; refundedCount: number; units: number; people: number; last: string | null;
  series: MoneyPoint[]; methods: Breakdown[]; byType: Breakdown[]; byPromoter: Breakdown[]; byProduct: Breakdown[]; byBar: Breakdown[]; byStaff: Breakdown[]; perks: number;
}
const parseBreak = (list: any[] | null | undefined, name = 'nombre'): Breakdown[] => (list ?? []).map((x) => ({
  name: String(x[name] ?? ''), amount: n(x.monto), count: n(x.cantidad), ...(x.vip != null ? { vip: !!x.vip } : {}), ...(x.anuladas != null ? { voided: n(x.anuladas) } : {}),
}));
export function parseTxSummary(r: Record<string, any> | null | undefined): TxSummary {
  return {
    gross: n(r?.bruto), count: n(r?.cantidad), fees: n(r?.cargos), mpFees: n(r?.comision), refunded: n(r?.devuelto), refundedCount: n(r?.cantidad_devuelta),
    units: n(r?.unidades), people: n(r?.personas), last: r?.ultima ?? null,
    series: (r?.serie ?? []).map((p: any) => ({ t: p.t, amount: n(p.monto), count: n(p.cantidad) })),
    methods: parseBreak(r?.medios, 'id'), byType: parseBreak(r?.por_tipo), byPromoter: parseBreak(r?.por_publica),
    byProduct: parseBreak(r?.por_producto), byBar: parseBreak(r?.por_barra), byStaff: parseBreak(r?.por_barman), perks: n(r?.beneficios),
  };
}
/** Neto estimado: lo cobrado menos la comisión que se quedó Mercado Pago. */
export const netOf = (s: TxSummary) => s.gross - s.mpFees;
export const averageOf = (s: TxSummary) => (s.count ? Math.round(s.gross / s.count) : 0);

// ─── Escaneos ────────────────────────────────────────────────────────────────
export interface ScanPoint { t: string; ok: number; rejected: number }
export interface DoorRow { name: string; ok: number; rejected: number; reads?: number }
export interface TypeAttendance { name: string; vip: boolean; sold: number; inside: number }
export interface ScanSummary {
  sold: number; inside: number; qrTotal: number; qrScanned: number; capacity: number | null; byType: TypeAttendance[]; last15: number; entered: number; rejected: number; reads: number;
  /** Adicionales vendidos (bus, vaso, remera…), aparte de las personas de la fiesta. */
  extras: { name: string; kind: ExtraKind; sold: number; used: number }[];
  first: string | null; last: string | null; series: ScanPoint[]; byGate: DoorRow[]; byStaff: DoorRow[]; reasons: Record<string, number>;
  offline: number; offlineMaxDelay: number; manual: number;
  bar: { lookups: number; valid: number; rejected: number; people: number; avgBalance: number; reasons: Record<string, number>; series: ScanPoint[] };
}
const parseScanPoints = (list: any[] | null | undefined): ScanPoint[] => (list ?? []).map((p) => ({ t: p.t, ok: n(p.entraron), rejected: n(p.rechazos) }));
const parseDoor = (list: any[] | null | undefined): DoorRow[] => (list ?? []).map((x) => ({ name: String(x.nombre ?? ''), ok: n(x.entraron), rejected: n(x.rechazos), ...(x.lecturas != null ? { reads: n(x.lecturas) } : {}) }));
export function parseScanSummary(r: Record<string, any> | null | undefined): ScanSummary {
  const b = r?.barra ?? {};
  return {
    sold: n(r?.vendidas), inside: n(r?.adentro), qrTotal: n(r?.qr_total), qrScanned: n(r?.qr_escaneados), capacity: r?.capacidad == null ? null : n(r.capacidad),
    byType: (r?.por_tipo ?? []).map((x: any) => ({ name: String(x.nombre ?? ''), vip: !!x.vip, sold: n(x.vendidas), inside: n(x.adentro) })),
    last15: n(r?.ultimos_15), entered: n(r?.entraron), rejected: n(r?.rechazos), reads: n(r?.lecturas), first: r?.primera ?? null, last: r?.ultima ?? null,
    extras: (r?.adicionales ?? []).map((x: any) => ({ name: String(x.nombre ?? ''), kind: x.clase in EXTRA_TEXT ? x.clase : 'retiro', sold: n(x.vendidos), used: n(x.usados) })),
    series: parseScanPoints(r?.serie), byGate: parseDoor(r?.por_puesto), byStaff: parseDoor(r?.por_quien), reasons: r?.motivos ?? {},
    offline: n(r?.sin_senal), offlineMaxDelay: n(r?.sin_senal_demora_max), manual: n(r?.a_mano),
    bar: { lookups: n(b.consultas), valid: n(b.validas), rejected: n(b.rechazos), people: n(b.personas), avgBalance: n(b.saldo_promedio), reasons: b.motivos ?? {}, series: parseScanPoints(b.serie) },
  };
}

/** "3 min", "1 h 5 min": demoras de los ingresos sin señal. */
export function duration(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 1) return 'menos de 1 min';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
