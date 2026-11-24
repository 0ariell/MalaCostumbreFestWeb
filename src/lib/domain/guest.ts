/**
 * Rol "invitado": solo mira datos de UNA fecha, y solo los bloques que un dueño le prendió.
 * Cada bloque es un interruptor principal y suma detalles que se prenden aparte (la plata, el gráfico por hora,
 * cada dato personal de los compradores...). La base decide qué devuelve (guest_view, guest_buyers) y no manda lo
 * que no está prendido; esto solo da forma y nombres. Lo que no llega queda `undefined`, nunca en 0.
 */

export const GUEST_SCOPES = ['ventas', 'ingreso', 'barra', 'compradores'] as const;
export type GuestScope = (typeof GUEST_SCOPES)[number];

/** Detalles, en el orden en que los guarda la base. Un detalle cuenta solo con su bloque prendido. */
export const GUEST_DETAILS = [
  'ventas_plata', 'ingreso_hora', 'ingreso_puertas', 'barra_plata', 'barra_pagos', 'barra_productos', 'barra_detalle',
  'comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel',
] as const;
export type GuestDetail = (typeof GUEST_DETAILS)[number];

/** Nombre y una línea de ayuda de cada interruptor principal (Panel → Accesos del equipo). */
export const GUEST_SCOPE_INFO: Record<GuestScope, { label: string; help: string }> = {
  ventas: { label: 'Ventas', help: 'Cuántas compras y entradas: por día, por tipo de entrada y por pública. Sin plata.' },
  ingreso: { label: 'Ingreso', help: 'El total: cuánta gente entró y cuántos hay adentro.' },
  barra: { label: 'Barra', help: 'Cuántas ventas hubo en la barra. Sin plata ni cierres de caja.' },
  compradores: { label: 'Compradores', help: 'Cada compra con su código, entradas, tipos y fecha. Sin datos personales.' },
};

/** Cada detalle: a qué bloque pertenece, si es un dato personal (y cómo se nombra en la confirmación) y si necesita otro detalle prendido. */
export const GUEST_DETAIL_INFO: Record<GuestDetail, { scope: GuestScope; label: string; help: string; personal?: string; needs?: GuestDetail; needsText?: string }> = {
  ventas_plata: { scope: 'ventas', label: 'Plata', help: 'Recaudado, cobrado por fuera, devuelto y el monto de cada lista.' },
  ingreso_hora: { scope: 'ingreso', label: 'Por hora', help: 'El gráfico de ingresos hora por hora.' },
  ingreso_puertas: { scope: 'ingreso', label: 'Por puerta y rechazos', help: 'Cada puesto, los rechazos, las lecturas y las que pasaron sin señal.' },
  barra_plata: { scope: 'barra', label: 'Plata', help: 'Total vendido y el monto de cada detalle.' },
  barra_pagos: { scope: 'barra', label: 'Cómo se pagó', help: 'Efectivo, transferencia, saldo de entradas y beneficios.', needs: 'barra_plata', needsText: 'Necesita ver la plata de la barra.' },
  barra_productos: { scope: 'barra', label: 'Lo más vendido', help: 'Cuántas unidades de cada producto.' },
  barra_detalle: { scope: 'barra', label: 'Por barra y por hora', help: 'Cuántas ventas en cada barra y en cada hora.' },
  comp_nombre: { scope: 'compradores', label: 'Nombre', help: 'El nombre de quien compró.', personal: 'el nombre' },
  comp_dni: { scope: 'compradores', label: 'DNI', help: 'El DNI de quien compró.', personal: 'el DNI' },
  comp_mail: { scope: 'compradores', label: 'Mail', help: 'El mail de quien compró.', personal: 'el mail' },
  comp_tel: { scope: 'compradores', label: 'Teléfono', help: 'El teléfono de quien compró, si lo cargó.', personal: 'el teléfono' },
};

export const detailsOf = (scope: GuestScope): GuestDetail[] => GUEST_DETAILS.filter((d) => GUEST_DETAIL_INFO[d].scope === scope);

export const isGuestScope = (s: unknown): s is GuestScope => typeof s === 'string' && (GUEST_SCOPES as readonly string[]).includes(s);
export const isGuestDetail = (s: unknown): s is GuestDetail => typeof s === 'string' && (GUEST_DETAILS as readonly string[]).includes(s);

/** Prende o apaga un interruptor, sin repetidos y siempre en el mismo orden (el mismo que guarda la base). */
export function toggleScope(scopes: readonly GuestScope[], scope: GuestScope, on: boolean): GuestScope[] {
  const next = new Set(scopes);
  if (on) next.add(scope); else next.delete(scope);
  return GUEST_SCOPES.filter((s) => next.has(s));
}

/** Lo que un dueño le prendió a un invitado: bloques y detalles. */
export interface GuestState { scopes: GuestScope[]; details: GuestDetail[] }

/**
 * Prende o apaga un bloque o un detalle y devuelve el estado completo que se guarda.
 * Apagar un bloque apaga también sus detalles, y apagar la plata de la barra apaga "Cómo se pagó": lo que se ve
 * prendido es lo que el invitado ve, y volver a prender un bloque no devuelve en silencio datos personales.
 */
export function toggleAccess(state: GuestState, key: GuestScope | GuestDetail, on: boolean): GuestState {
  if (isGuestScope(key)) {
    const scopes = toggleScope(state.scopes, key, on);
    return { scopes, details: on ? [...state.details] : state.details.filter((d) => GUEST_DETAIL_INFO[d].scope !== key) };
  }
  const next = new Set(state.details);
  if (on) next.add(key); else next.delete(key);
  for (const d of GUEST_DETAILS) { const needs = GUEST_DETAIL_INFO[d].needs; if (needs && !next.has(needs)) next.delete(d); }
  return { scopes: [...state.scopes], details: GUEST_DETAILS.filter((d) => next.has(d)) };
}

/** Si un detalle se puede tocar: su bloque prendido y, si necesita otro detalle, ese también. */
export function detailBlocked(state: GuestState, detail: GuestDetail): string | null {
  const info = GUEST_DETAIL_INFO[detail];
  if (!state.scopes.includes(info.scope)) return `Prendé ${GUEST_SCOPE_INFO[info.scope].label} para elegirlo.`;
  if (info.needs && !state.details.includes(info.needs)) return info.needsText ?? 'Necesita otro dato prendido.';
  return null;
}

/** "a, b y c" */
const joinList = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);
/** "a, b ni c" (después de un "No ve") */
const joinNi = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ni ${xs[xs.length - 1]}`);

/**
 * "Así lo ve": lo que un invitado ve con estos interruptores, en una o dos frases (para el dueño, arriba de los interruptores).
 * `sees` va después de "Así lo ve Carla: " (en minúscula); `hidden` es una frase aparte ("No ve la barra ni los compradores.").
 * Usa la misma regla que la base: un detalle cuenta solo con su bloque prendido, y "Cómo se pagó" solo con la plata.
 */
export function guestSummary(state: GuestState): { sees: string; hidden: string } {
  const on = (d: GuestDetail) => state.details.includes(d) && state.scopes.includes(GUEST_DETAIL_INFO[d].scope)
    && (!GUEST_DETAIL_INFO[d].needs || state.details.includes(GUEST_DETAIL_INFO[d].needs!));
  const parts: string[] = [];
  if (state.scopes.includes('ventas')) parts.push(on('ventas_plata') ? 'las ventas con la plata' : 'las ventas en cantidades (sin plata)');
  if (state.scopes.includes('ingreso')) {
    const extra = [on('ingreso_hora') && 'por hora', on('ingreso_puertas') && 'por puerta'].filter(Boolean) as string[];
    parts.push(extra.length ? `el ingreso, también ${joinList(extra)}` : 'el total del ingreso');
  }
  if (state.scopes.includes('barra')) {
    const extra = [on('barra_pagos') && 'cómo se pagó', on('barra_productos') && 'lo más vendido', on('barra_detalle') && 'por barra y por hora'].filter(Boolean) as string[];
    parts.push(`la barra ${on('barra_plata') ? 'con la plata' : 'en cantidades (sin plata)'}${extra.length ? `, ${joinList(extra)}` : ''}`);
  }
  if (state.scopes.includes('compradores')) {
    const personal = (['comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel'] as const).filter(on).map((d) => GUEST_DETAIL_INFO[d].label.toLowerCase().replace('dni', 'DNI'));
    parts.push(personal.length ? `los compradores con ${joinList(personal)}` : 'los compradores sin datos personales (solo el código de cada compra)');
  }
  const off = GUEST_SCOPES.filter((sc) => !state.scopes.includes(sc)).map((sc) => ({ ventas: 'las ventas', ingreso: 'el ingreso', barra: 'la barra', compradores: 'los compradores' })[sc]);
  return {
    sees: parts.length ? `${joinList(parts)}.` : 'nada todavía (le aparece "Pedíselo a quien te invitó").',
    hidden: parts.length && off.length ? `No ve ${joinNi(off)}.` : '',
  };
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const s = (v: unknown) => (v == null ? '' : String(v));
const scopesOf = (v: unknown): GuestScope[] => (Array.isArray(v) ? GUEST_SCOPES.filter((x) => v.includes(x)) : []);
const detailsListOf = (v: unknown): GuestDetail[] => (Array.isArray(v) ? GUEST_DETAILS.filter((x) => v.includes(x)) : []);
/** Un número que puede no haber llegado (porque no está prendido): undefined, no 0. */
const opt = (o: any, k: string): number | undefined => (o && typeof o === 'object' && k in o ? n(o[k]) : undefined);
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);

export interface GuestRow { name: string; amount?: number; count: number; people?: number; vip?: boolean }
export interface GuestPoint { t: string; amount?: number; count: number }
export interface GuestSales {
  orders: number; sold: number; quota: number; last: string | null;
  byDay: GuestPoint[]; byType: GuestRow[]; byPromoter: GuestRow[];
  /** Solo con "Plata". */
  money?: { gross: number; outside: number; refunded: number };
}
export interface GuestDoor {
  sold: number; inside: number; capacity: number | null; entered: number; last15: number; first: string | null; last: string | null;
  /** Solo con "Por hora" (los rechazos, solo si además está "Por puerta y rechazos"). */
  byHour?: { t: string; ok: number; rejected?: number }[];
  /** Solo con "Por puerta y rechazos". */
  gates?: { rejected: number; reads: number; offline: number; byGate: { name: string; ok: number; rejected: number }[] };
}
export interface GuestBar {
  sales: number; voided: number;
  /** Solo con "Plata". */
  total?: number;
  /** Solo con "Cómo se pagó" (que exige la plata). */
  payments?: { cash: number; transfer: number; wallet: number; perks: number };
  byProduct?: GuestRow[];
  byBar?: GuestRow[];
  byHour?: GuestPoint[];
}
export interface GuestView {
  event: { id: string; name: string; startsAt: string; venue: string; status: string; capacity: number };
  scopes: GuestScope[];
  details: GuestDetail[];
  sales?: GuestSales;
  door?: GuestDoor;
  bar?: GuestBar;
}

const rows = (v: unknown): GuestRow[] => list(v).map((x: any) => ({
  name: s(x?.nombre), count: n(x?.cantidad),
  ...(opt(x, 'monto') !== undefined ? { amount: opt(x, 'monto') } : {}),
  ...(opt(x, 'personas') !== undefined ? { people: opt(x, 'personas') } : {}),
  ...(x?.vip != null ? { vip: !!x.vip } : {}),
}));
const points = (v: unknown): GuestPoint[] => list(v).map((p: any) => ({ t: s(p?.t), count: n(p?.cantidad), ...(opt(p, 'monto') !== undefined ? { amount: opt(p, 'monto') } : {}) }));

export function parseGuestView(r: any): GuestView {
  const e = r?.event ?? {};
  const view: GuestView = {
    event: { id: s(e.id), name: s(e.name), startsAt: s(e.starts_at), venue: s(e.venue), status: s(e.status), capacity: n(e.capacity) },
    scopes: scopesOf(r?.scopes),
    details: detailsListOf(r?.details),
  };
  if (r?.ventas) {
    const v = r.ventas;
    view.sales = {
      orders: n(v.compras), sold: n(v.vendidas), quota: n(v.cupo), last: v.ultima ?? null,
      byDay: points(v.por_dia), byType: rows(v.por_tipo), byPromoter: rows(v.por_publica),
      ...('recaudado' in v ? { money: { gross: n(v.recaudado), outside: n(v.por_fuera), refunded: n(v.devuelto) } } : {}),
    };
  }
  if (r?.ingreso) {
    const d = r.ingreso;
    view.door = {
      sold: n(d.vendidas), inside: n(d.adentro), capacity: d.capacidad == null ? null : n(d.capacidad), entered: n(d.entraron), last15: n(d.ultimos_15),
      first: d.primera ?? null, last: d.ultima ?? null,
      ...('por_hora' in d ? { byHour: list(d.por_hora).map((p: any) => ({ t: s(p?.t), ok: n(p?.entraron), ...(opt(p, 'rechazos') !== undefined ? { rejected: opt(p, 'rechazos') } : {}) })) } : {}),
      ...('por_puesto' in d ? { gates: {
        rejected: n(d.rechazos), reads: n(d.lecturas), offline: n(d.sin_senal),
        byGate: list(d.por_puesto).map((x: any) => ({ name: s(x?.nombre), ok: n(x?.entraron), rejected: n(x?.rechazos) })),
      } } : {}),
    };
  }
  if (r?.barra) {
    const b = r.barra;
    view.bar = {
      sales: n(b.ventas), voided: n(b.anuladas),
      ...('total' in b ? { total: n(b.total) } : {}),
      ...('efectivo' in b ? { payments: { cash: n(b.efectivo), transfer: n(b.transferencia), wallet: n(b.saldo), perks: n(b.beneficios) } } : {}),
      ...('por_producto' in b ? { byProduct: rows(b.por_producto) } : {}),
      ...('por_barra' in b ? { byBar: rows(b.por_barra) } : {}),
      ...('por_hora' in b ? { byHour: points(b.por_hora) } : {}),
    };
  }
  return view;
}

export const BUYER_FIELDS = ['name', 'dni', 'email', 'phone'] as const;
export type BuyerField = (typeof BUYER_FIELDS)[number];
export interface GuestBuyer { id: string; code: string; at: string; tickets: number; types: string; name?: string; dni?: string; email?: string; phone?: string }
export interface GuestBuyersPage { total: number; fields: BuyerField[]; rows: GuestBuyer[] }

export function parseGuestBuyers(r: any): GuestBuyersPage {
  const rowsIn = list(r?.rows);
  // Qué datos personales llegan: lo dice la base; si no lo dice, lo que traen las filas.
  const fields = Array.isArray(r?.fields) ? BUYER_FIELDS.filter((f) => r.fields.includes(f)) : BUYER_FIELDS.filter((f) => rowsIn.some((x: any) => x && f in x));
  return {
    total: n(r?.total),
    fields,
    rows: rowsIn.map((x: any) => {
      const b: GuestBuyer = { id: s(x?.id), code: s(x?.code), at: s(x?.at), tickets: n(x?.entradas), types: s(x?.tipos) };
      for (const f of fields) b[f] = s(x?.[f]);
      return b;
    }),
  };
}

/** Un invitado en la lista del dueño. */
export interface GuestAccess extends GuestState { userId: string; name: string; email: string; active: boolean; updatedAt: string | null }

export function parseGuestList(r: unknown): GuestAccess[] {
  return (Array.isArray(r) ? r : []).map((x: any) => ({
    userId: s(x?.user_id), name: s(x?.name), email: s(x?.email), active: !!x?.active,
    scopes: scopesOf(x?.scopes), details: detailsListOf(x?.details), updatedAt: x?.updated_at ?? null,
  }));
}

export function parseGuestState(r: any): GuestState {
  return { scopes: scopesOf(r?.scopes), details: detailsListOf(r?.details) };
}
