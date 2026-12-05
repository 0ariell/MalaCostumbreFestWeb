/**
 * Varias fechas: las fechas a las que entra cada persona, crear una fecha nueva y subir su portada.
 * La base decide quién puede qué (my_events, owner_create_event y la carpeta "portadas").
 */
import { eventEnded, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type EventInfo, type Result, type Role } from '@/lib/domain/types';

export interface MyEvent {
  id: string;
  name: string;
  date: string;
  endsAt?: string | null;
  venue: string;
  status: EventInfo['status'];
  cover: string | null;
  capacity: number;
  roles: Role[];
  /** Personas vendidas y lugares a la venta: solo dueños y organizadores. */
  sold: number | null;
  quota: number | null;
  /** ¿Manejamos barra y puerta en esta fecha? */
  bar: boolean;
  door: boolean;
  /** ¿Aparece en la web? (los dueños la muestran u ocultan desde ¿Qué fecha?) */
  web: boolean;
  /** ¿La web dice cuántas quedan? */
  showRemaining: boolean;
  /** Recaudado por entradas (compras pagadas + saldos de señas) y personas que ya entraron: solo dueños y organizadores. */
  revenue: number | null;
  inside: number | null;
  /** Solo dueños: ¿se puede borrar? Si no, por qué (tiene ventas, es la única fecha…). */
  deletable: boolean;
  deleteBlock: string | null;
  /**
   * Solo dueños, cuando no se puede borrar normal: undefined = no aplica; null = se puede "borrar con ventas" (terminó y no
   * queda plata en el aire); texto = qué falta resolver antes (decisión 013).
   */
  retireBlock?: string | null;
}

/** Una fecha borrada con ventas: sus registros quedan guardados y un dueño de esa fecha la puede restaurar. */
export interface RetiredEvent {
  id: string; name: string; date: string; venue: string; retiredAt: string; retiredBy: string | null;
  paidOrders: number; collected: number;
}

export interface NewEventInput {
  name: string;
  /** ISO, hora argentina ya resuelta. */
  startsAt: string;
  endsAt?: string;
  web?: boolean;
  showRemaining?: boolean;
  venue: string;
  address: string;
  capacity: number;
  minAge: number;
  doorsOpen: string;
  cover: string | null;
  bar: boolean;
  door: boolean;
}
export interface CopyOptions { entradas: boolean; barra: boolean; equipo: boolean; comisiones: boolean; bloqueados: boolean }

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

/**
 * Fecha de la noche: una fiesta que empieza de madrugada (antes de las 8) es de la noche anterior.
 * "Viernes 27 a la 01:15" = madrugada del sábado 28. Así se muestra y así se carga.
 */
export const NIGHT_CUTOFF_H = 8;
const nightOf = (iso: string) => new Date(new Date(iso).getTime() - NIGHT_CUTOFF_H * 3600e3);

/** Día de la noche + hora argentina (sin horario de verano: UTC−3) → ISO. Una hora de madrugada cae al día siguiente. */
export function argentinaToIso(day: string, hhmm: string): string {
  const d = new Date(`${day}T${hhmm}:00-03:00`);
  if (Number(hhmm.slice(0, 2)) < NIGHT_CUTOFF_H) d.setTime(d.getTime() + 24 * 3600e3);
  return d.toISOString();
}

/** Una fecha está terminada cuando pasaron 18 h desde que empezó o la marcaron como finalizada. */
export const isPast = (e: Pick<MyEvent, 'date' | 'status' | 'endsAt'>, now = Date.now()) =>
  e.status === 'finalizado' || eventEnded(e.date, now, e.endsAt);

/** Última lista de fechas de esta persona, guardada en el celular: "¿Qué fecha?" y la puerta se dibujan al instante. */
export const MINE_CACHE = 'mc-fechas-cache';
let inflight: Promise<Result<MyEvent[]>> | null = null;
let inflightAt = 0;

async function fetchMine(): Promise<Result<MyEvent[]>> {
  const r = await rpc<any[]>('my_events', {});
  if (!r.ok) return r;
  const list: MyEvent[] = (r.value ?? []).map((e) => ({
    id: e.id, name: e.name ?? '', date: e.starts_at, endsAt: e.ends_at ?? null, venue: e.venue ?? '', status: e.status, cover: e.cover ?? null,
    capacity: Number(e.capacity) || 0, roles: (e.roles ?? []) as Role[],
    sold: e.sold == null ? null : Number(e.sold), quota: e.quota == null ? null : Number(e.quota),
    bar: e.bar !== false, door: e.door !== false, web: e.web !== false, showRemaining: e.show_remaining === true,
    revenue: e.revenue == null ? null : Number(e.revenue), inside: e.inside == null ? null : Number(e.inside),
    deletable: e.deletable === true, deleteBlock: typeof e.delete_block === 'string' ? e.delete_block : null,
    retireBlock: 'retire_block' in e && e.delete_block ? (typeof e.retire_block === 'string' ? e.retire_block : null) : undefined,
  }));
  try { localStorage.setItem(MINE_CACHE, JSON.stringify(list)); } catch { /* sin almacenamiento */ }
  return ok(list);
}

export const events = {
  /** Una sola consulta compartida: si el panel ya la pidió al arrancar, la pantalla de fechas usa la misma respuesta. */
  mine(): Promise<Result<MyEvent[]>> {
    if (!inflight || Date.now() - inflightAt > 15_000) {
      inflightAt = Date.now();
      inflight = fetchMine().then((r) => { if (!r.ok) inflight = null; return r; });
    }
    return inflight;
  },
  /** Lo último que se vio, sin esperar la red (puede estar un poco viejo). */
  cached(): MyEvent[] | null {
    try { const v = JSON.parse(localStorage.getItem(MINE_CACHE) || 'null'); return Array.isArray(v) ? v : null; } catch { return null; }
  },

  /** Opciones de una fecha sin abrirla (solo dueños): mostrarla en la web y decir cuántas quedan. Lo que no se manda no cambia. */
  async options(id: string, o: { web?: boolean; showRemaining?: boolean }): Promise<Result<void>> {
    const r = await rpc<unknown>('owner_event_options', { p_event: id, p_web: o.web ?? null, p_show_remaining: o.showRemaining ?? null });
    inflight = null;
    return r.ok ? ok(undefined) : r;
  },
  /** Abrir o cerrar la venta de una fecha sin abrirla (solo dueños). */
  async setSale(id: string, status: 'en_venta' | 'pausada'): Promise<Result<void>> {
    const r = await rpc<unknown>('set_sale_status', { p_event: id, p_status: status, p_opens_at: null });
    inflight = null;
    return r.ok ? ok(undefined) : r;
  },
  /** Mostrar u ocultar la fecha en la web (solo dueños). No cambia la venta ni lo que ve el equipo. */
  async setWebVisible(id: string, visible: boolean): Promise<Result<void>> {
    const r = await rpc<unknown>('owner_set_web_visible', { p_event: id, p_visible: visible });
    inflight = null;
    return r.ok ? ok(undefined) : r;
  },
  /**
   * Borrar una fecha para siempre (solo dueños). Hay que mandar el nombre tal como lo escribió el dueño.
   * El servidor se niega si tiene ventas, cobros o historial, y queda en la auditoría.
   */
  async remove(id: string, confirmName: string): Promise<Result<void>> {
    const r = await rpc<unknown>('owner_delete_event', { p_event: id, p_confirm_name: confirmName });
    inflight = null;
    if (r.ok) {
      try { localStorage.setItem(MINE_CACHE, JSON.stringify((events.cached() ?? []).filter((e) => e.id !== id))); } catch { /* sin almacenamiento */ }
    }
    return r.ok ? ok(undefined) : r;
  },

  /**
   * Borrar una fecha terminada que tiene ventas (solo dueños, decisión 013): desaparece del panel para todo el equipo y de
   * la web; compras, pagos y entradas quedan guardados y se puede restaurar. Hay que confirmar que ya se devolvió todo.
   */
  async retire(id: string, confirmName: string): Promise<Result<void>> {
    const r = await rpc<unknown>('owner_retire_event', { p_event: id, p_confirm_name: confirmName, p_refunds_done: true });
    inflight = null;
    if (r.ok) {
      try { localStorage.setItem(MINE_CACHE, JSON.stringify((events.cached() ?? []).filter((e) => e.id !== id))); } catch { /* sin almacenamiento */ }
    }
    return r.ok ? ok(undefined) : r;
  },
  async retired(): Promise<Result<RetiredEvent[]>> {
    const r = await rpc<any[]>('owner_retired_events', {});
    if (!r.ok) return r;
    return ok((r.value ?? []).map((e) => ({
      id: e.id, name: e.name ?? '', date: e.starts_at, venue: e.venue ?? '', retiredAt: e.retired_at, retiredBy: e.retired_by ?? null,
      paidOrders: Number(e.summary?.compras_pagadas) || 0, collected: Number(e.summary?.cobrado) || 0,
    })));
  },
  async restore(id: string): Promise<Result<void>> {
    const r = await rpc<unknown>('owner_restore_event', { p_event: id });
    inflight = null;
    return r.ok ? ok(undefined) : r;
  },

  async create(from: string, input: NewEventInput, copy: CopyOptions): Promise<Result<string>> {
    if (!input.name.trim()) return fail('Poné un nombre.');
    if (Number.isNaN(new Date(input.startsAt).getTime())) return fail('Elegí el día y la hora.');
    if (new Date(input.startsAt).getTime() < Date.now()) return fail('Esa fecha ya pasó.');
    if (!(input.capacity >= 1)) return fail('El aforo tiene que ser de al menos 1 persona.');
    return rpc<string>('owner_create_event', {
      p_from: from,
      p_data: {
        name: input.name.trim(), starts_at: input.startsAt, ends_at: input.endsAt, venue: input.venue.trim(), address: input.address.trim(),
        capacity: input.capacity, min_age: input.minAge, doors_open: input.doorsOpen.trim(), cover: input.cover,
        bar_enabled: input.bar, door_enabled: input.door, web_hidden: input.web === false, show_remaining: input.showRemaining === true,
      },
      p_copy: copy,
    });
  },

  /** Sube la portada a la carpeta pública y devuelve su dirección. Antes la achica (las tarjetas no necesitan más de 1600 px). */
  async uploadCover(original: File): Promise<Result<string>> {
    if (!/^image\/(jpeg|png|webp)$/.test(original.type)) return fail('La portada tiene que ser una foto JPG, PNG o WEBP.');
    const file = await shrink(original);
    if (file.size > 5 * 1024 * 1024) return fail('La foto pesa más de 5 MB. Probá con una más chica.');
    const token = await auth.accessToken();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${crypto.randomUUID()}.${ext}`;
    try {
      const res = await fetch(`${supabaseUrl}/storage/v1/object/portadas/${path}`, {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': file.type, 'cache-control': '31536000' },
        body: file, signal: AbortSignal.timeout(60000),
      });
      if (res.status === 401 || res.status === 403) return fail('Solo un dueño puede subir la portada.');
      if (!res.ok) return fail('No se pudo subir la foto. Probá de nuevo.');
      return ok(`${supabaseUrl}/storage/v1/object/public/portadas/${path}`);
    } catch { return fail('No hay conexión. Probá de nuevo.'); }
  },
};

/** Achica la foto en el celular (lado mayor 1600 px, WEBP). Si el navegador no puede, sube la original. */
export async function shrink(file: File, max = 1600): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], 'portada.webp', { type: 'image/webp' });
  } catch { return file; }
}

const TZ = 'America/Argentina/Buenos_Aires';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace('.', '');
/** "Vie 27/11" (la noche: una fiesta de madrugada muestra el día anterior) */
export function shortDate(iso: string): string {
  const d = nightOf(iso);
  if (Number.isNaN(d.getTime())) return '';
  const wd = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: TZ }).format(d);
  const dm = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', timeZone: TZ }).format(d);
  return `${cap(wd)} ${dm}`;
}
/** "Viernes 27 de noviembre" (la noche) */
export function longDate(iso: string): string {
  const d = nightOf(iso);
  if (Number.isNaN(d.getTime())) return '';
  return cap(new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).format(d).replace(',', ''));
}
/** "23:00" */
export function hourOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(d);
}
/** "2026-11-27": el día de la noche en hora argentina (para el campo "Día"; la hora va aparte). */
export function dayOf(iso: string, calendarDay = false): string {
  const d = calendarDay ? new Date(iso) : nightOf(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TZ }).format(d);
}
