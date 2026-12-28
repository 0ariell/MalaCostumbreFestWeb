import { publicHomeUrl, readPublicHome, type PublicHome } from '../src/lib/domain/publicHome';

/**
 * Lo que la web pública necesita de la base, en una sola consulta (`public_boot`) y con memoria corta (plan de infraestructura I1 e I2):
 *  - hasta 10 s se usa tal cual;
 *  - de 10 a 30 s se usa y se renueva por detrás: quien visita no espera;
 *  - si la base falla, vale hasta 60 s. Más viejo no se usa nunca.
 * Hay dos memorias: la de este Worker y el caché del centro de datos de Cloudflare. Solo guarda datos públicos, iguales para todos.
 * La compra no depende de esto: el servidor vuelve a calcular precios y lugares.
 */
export interface BootData {
  home: PublicHome;
  /** Faltan en pantalla de espera, sin fecha, o si hubo que usar la consulta de antes. */
  catalog?: unknown;
  published?: unknown;
  /** ¿Alguna fecha está en pantalla de espera? undefined = no se sabe. */
  waiting?: boolean;
  /** La fecha que se abre cuando nadie eligió otra (`principal_event`). */
  principal?: string | null;
}
export interface Loaded extends BootData {
  /** Hora de la base en este momento (la de la respuesta más lo que pasó desde entonces). */
  now: number;
  ageMs: number;
}
export interface Ctx { waitUntil(work: Promise<unknown>): void }
interface DbEnv { SUPABASE_URL: string; SUPABASE_KEY: string }
interface Entry { at: number; data: BootData }

export const FRESH_MS = 10_000;
export const STALE_MS = 30_000;
export const ERROR_MS = 60_000;
const MAX_KEYS = 50;
/** Después de una falla se deja descansar a la base: mientras tanto la página sale igual, sin datos. */
const REST_MS = 5_000;

const memory = new Map<string, Entry>();
const refreshing = new Map<string, number>();
let failedAt = -Infinity;

/** Solo para las pruebas: cada una arranca sin nada guardado. */
export function resetCache(): void {
  memory.clear();
  refreshing.clear();
  failedAt = -Infinity;
}

const baseNow = (e: Entry, now: number) => Date.parse(e.data.home.server_now) + (now - e.at);

/** Lo guardado deja de servir si pasó el tiempo, si la fecha ya terminó o si se cumplió su pantalla de espera. */
function usable(e: Entry | undefined, maxAge: number, now: number): Entry | undefined {
  if (!e || now - e.at > maxAge || now < e.at) return undefined;
  const event = e.data.home.event;
  if (!event) return e;
  const at = baseNow(e, now);
  if (Date.parse(event.ends_at) <= at) return undefined;
  const until = event.settings?.site_gate_enabled === true ? Date.parse(String(event.settings.site_gate_until)) : NaN;
  return until > Date.parse(e.data.home.server_now) && until <= at ? undefined : e;
}

const out = (e: Entry, now: number): Loaded => ({ ...e.data, now: baseNow(e, now), ageMs: now - e.at });

function remember(key: string, e: Entry): void {
  memory.delete(key);
  memory.set(key, e);
  // Links inventados no pueden llenar la memoria: se va el más viejo.
  if (memory.size > MAX_KEYS) memory.delete(memory.keys().next().value!);
}

const shared = (): Cache | undefined => (globalThis as { caches?: { default?: Cache } }).caches?.default;
const sharedKey = (origin: string, key: string) => new Request(`${origin}/__portada/v1?${new URLSearchParams({ fecha: key })}`);

async function fromShared(origin: string, key: string): Promise<Entry | undefined> {
  try {
    const hit = await shared()?.match(sharedKey(origin, key));
    return hit ? await hit.json() as Entry : undefined;
  } catch { return undefined; }
}

async function toShared(origin: string, key: string, e: Entry): Promise<void> {
  try {
    await shared()?.put(sharedKey(origin, key), new Response(JSON.stringify(e), {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ERROR_MS / 1000}` },
    }));
  } catch { /* sin caché compartido: queda la memoria de este Worker */ }
}

async function ask(env: DbEnv, fecha: string | null): Promise<BootData> {
  try {
    const url = publicHomeUrl(env.SUPABASE_URL, env.SUPABASE_KEY, fecha).replace('/rpc/public_home?', '/rpc/public_boot?');
    const r = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) throw new Error(`public_boot ${r.status}`);
    const d = await r.json() as BootData | null;
    if (!d?.home || !Array.isArray(d.home.events) || !Number.isFinite(Date.parse(d.home.server_now))) throw new Error('public_boot: respuesta inválida');
    return d;
  } catch (e) {
    console.warn('portada: public_boot no contestó', e instanceof Error ? e.message : e);
    // La consulta de antes, más liviana: alcanza para la vista previa y la web pide el resto sola.
    return { home: await readPublicHome(env.SUPABASE_URL, env.SUPABASE_KEY, fecha, 1500) };
  }
}

async function load(env: DbEnv, origin: string, key: string, fecha: string | null, ctx?: Ctx): Promise<Entry> {
  try {
    const data = await ask(env, fecha);
    const e: Entry = { at: Date.now(), data };
    failedAt = -Infinity;
    remember(key, e);
    const saved = toShared(origin, key, e);
    if (ctx) ctx.waitUntil(saved); else await saved;
    return e;
  } catch (e) {
    failedAt = Date.now();
    console.warn('portada: la base no contestó', e instanceof Error ? e.message : e);
    throw e;
  }
}

/** Datos de la portada (o de la fecha del link). Tira error si no hay nada que sirva. */
export async function loadBoot(env: DbEnv, origin: string, fecha: string | null, ctx?: Ctx): Promise<Loaded> {
  // Un texto que no puede ser una fecha no llega a la base: si diera error, haría descansar también a los links buenos.
  if (fecha !== null && !/^[a-z0-9-]{1,160}$/.test(fecha)) throw new Error('Link de fecha inválido');
  const key = fecha ?? '';
  let now = Date.now();
  let entry = memory.get(key);
  if (!usable(entry, FRESH_MS, now)) {
    const other = await fromShared(origin, key);
    now = Date.now();
    if (other && usable(other, ERROR_MS, now) && other.at > (entry?.at ?? -Infinity)) { entry = other; remember(key, other); }
  }
  const fresh = usable(entry, FRESH_MS, now);
  if (fresh) return out(fresh, now);
  const resting = now - failedAt < REST_MS;
  const stale = usable(entry, STALE_MS, now);
  if (ctx && stale) {
    // Una sola renovación a la vez por fecha. No se comparte la promesa entre visitas: Cloudflare no lo permite.
    if (!resting && now - (refreshing.get(key) ?? -Infinity) > REST_MS) {
      refreshing.set(key, now);
      ctx.waitUntil(load(env, origin, key, fecha, ctx).catch(() => undefined).finally(() => refreshing.delete(key)));
    }
    return out(stale, now);
  }
  if (!resting) {
    try { return out(await load(env, origin, key, fecha, ctx), Date.now()); } catch { now = Date.now(); }
  }
  const old = usable(entry, ERROR_MS, now);
  if (old) return out(old, now);
  throw new Error('Sin datos de la portada');
}
