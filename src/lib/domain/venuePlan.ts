/**
 * Plano del lugar como dato (plan de escalado F6.3). Cada fecha guarda su plano en `settings.venuePlan`: una imagen
 * y las mesas encima, cada una con su número, posición, tamaño, forma y la entrada de mesa que la vende.
 * Las medidas van en porcentaje de la imagen (x, y = centro de la mesa), así el plano se ve igual en cualquier pantalla.
 * Lo que venga de la base pasa siempre por `sanitizePlan`: un plano viejo o roto nunca rompe la web.
 */
export type SpotShape = 'rect' | 'round';
export interface Spot {
  /** Identificador de la mesa dentro del plano (no cambia al renombrarla). */
  id: string;
  /** Lo que se lee encima de la mesa: "4", "VIP 2", "RAKATA". */
  n: string;
  x: number;
  y: number;
  w: number;
  h: number;
  shape: SpotShape;
  /** La entrada de mesa que vende esta mesa (sin entrada: se dibuja pero no se puede reservar). */
  ticketTypeId?: string;
}
export interface Plan {
  layout: 'image';
  /** Imagen del plano: HTTPS (subida desde el panel) o una de `/brand/`. */
  image: string;
  /** Ancho / alto de la imagen, para reservar el lugar antes de que cargue (evita saltos). */
  ratio?: number;
  tables: Spot[];
}

export const SPOT_DEFAULT = { w: 9, h: 6 } as const;
export const SPOT_LIMITS = { min: 2, max: 40, maxSpots: 120, maxLabel: 12 } as const;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Lo que se lee sobre la mesa a partir del nombre de la entrada: "MESA 4" → "4", "LA MALA" igual. */
export const spotLabel = (name?: string | false) => (name ? name.trim().replace(/^mesa\s+(?=\S)/i, '').slice(0, SPOT_LIMITS.maxLabel) : '');

/** Imágenes que acepta el plano (lo mismo que valida la base). */
export const validPlanImage = (v: unknown): v is string =>
  typeof v === 'string' && (/^https:\/\/\S+$/.test(v) || /^\/brand\/[a-z0-9][a-z0-9._-]*$/.test(v));

/**
 * Plano listo para usar, o null si no hay (o no sirve). `names` (id de entrada → nombre) completa el número de las
 * mesas guardadas con el formato viejo, que solo tenía `ticketTypeId`, `x` e `y`.
 */
export function sanitizePlan(raw: unknown, names: Record<string, string> = {}): Plan | null {
  if (!isObj(raw) || raw.layout !== 'image' || !validPlanImage(raw.image)) return null;
  const seen = new Set<string>();
  const tables: Spot[] = [];
  for (const s of Array.isArray(raw.tables) ? raw.tables : []) {
    if (!isObj(s) || tables.length >= SPOT_LIMITS.maxSpots) continue;
    const x = num(s.x), y = num(s.y);
    if (x === null || y === null) continue;
    const ticketTypeId = typeof s.ticketTypeId === 'string' && s.ticketTypeId ? s.ticketTypeId : undefined;
    const id = typeof s.id === 'string' && s.id ? s.id.slice(0, 40) : ticketTypeId ?? `m${tables.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label = typeof s.n === 'string' && s.n.trim() ? s.n.trim() : spotLabel(ticketTypeId && names[ticketTypeId]) || String(tables.length + 1);
    tables.push({
      id, n: label.slice(0, SPOT_LIMITS.maxLabel),
      x: round1(clamp(x, 0, 100)), y: round1(clamp(y, 0, 100)),
      w: round1(clamp(num(s.w) ?? SPOT_DEFAULT.w, SPOT_LIMITS.min, SPOT_LIMITS.max)),
      h: round1(clamp(num(s.h) ?? SPOT_DEFAULT.h, SPOT_LIMITS.min, SPOT_LIMITS.max)),
      shape: s.shape === 'round' ? 'round' : 'rect',
      ...(ticketTypeId ? { ticketTypeId } : {}),
    });
  }
  const ratio = num(raw.ratio);
  return { layout: 'image', image: raw.image, ...(ratio && ratio >= 0.1 && ratio <= 10 ? { ratio: Math.round(ratio * 1000) / 1000 } : {}), tables };
}

/**
 * Tamaño de una mesa nueva: el de la última del plano (así todas se ven iguales); sin mesas, cuadrada según la forma de
 * la imagen (el ancho se mide sobre el ancho de la imagen y el alto sobre el alto: en un plano alto, 9 × 6 sale estirada).
 */
function nextSize(plan: Plan): Pick<Spot, 'w' | 'h' | 'shape'> {
  const last = plan.tables[plan.tables.length - 1];
  if (last) return { w: last.w, h: last.h, shape: last.shape };
  const h = plan.ratio ? round1(clamp(SPOT_DEFAULT.w * plan.ratio, SPOT_LIMITS.min, SPOT_LIMITS.max)) : SPOT_DEFAULT.h;
  return { w: SPOT_DEFAULT.w, h, shape: 'rect' };
}

/** Una mesa nueva en el centro (o corrida si ya hay una ahí), con el próximo número libre y el tamaño de las demás. */
export function newSpot(plan: Plan, ticketTypeId?: string, label?: string): Spot {
  const used = new Set(plan.tables.map((t) => t.n));
  let k = plan.tables.length + 1;
  while (used.has(String(k))) k++;
  const taken = (x: number, y: number) => plan.tables.some((t) => Math.abs(t.x - x) < 2 && Math.abs(t.y - y) < 2);
  let x = 50, y = 50;
  while (taken(x, y) && x < 95) { x += 4; y += 3; }
  let id = `m${Date.now().toString(36)}`;
  while (plan.tables.some((t) => t.id === id)) id += 'x';
  return { id, n: (label ?? String(k)).slice(0, SPOT_LIMITS.maxLabel), x, y: Math.min(y, 95), ...nextSize(plan), ...(ticketTypeId ? { ticketTypeId } : {}) };
}

/** Mueve una mesa sin que se salga de la imagen. */
export function moveSpot(s: Spot, dx: number, dy: number): Spot {
  return { ...s, x: round1(clamp(s.x + dx, 0, 100)), y: round1(clamp(s.y + dy, 0, 100)) };
}

/** Lo que el plano todavía no resuelve, para avisarle al dueño antes de guardar. */
export function planWarnings(plan: Plan, mesaIds: string[]): string[] {
  const out: string[] = [];
  const linked = new Map<string, number>();
  for (const t of plan.tables) if (t.ticketTypeId) linked.set(t.ticketTypeId, (linked.get(t.ticketTypeId) ?? 0) + 1);
  const missing = mesaIds.filter((id) => !linked.has(id)).length;
  if (missing) out.push(missing === 1 ? 'Una mesa a la venta no está en el plano: no se va a poder elegir desde el mapa.' : `${missing} mesas a la venta no están en el plano: no se van a poder elegir desde el mapa.`);
  if ([...linked.values()].some((n) => n > 1)) out.push('Hay dos mesas del plano con la misma entrada: al elegir una, se marcan las dos.');
  const labels = plan.tables.map((t) => t.n.toUpperCase());
  if (new Set(labels).size !== labels.length) out.push('Hay dos mesas con el mismo número.');
  return out;
}
