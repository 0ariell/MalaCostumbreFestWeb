/**
 * Rol "invitado": solo mira datos de UNA fecha, y solo los bloques que un dueño le prendió.
 * La base decide qué devuelve (guest_view, guest_buyers); esto solo da forma y nombres.
 */

export const GUEST_SCOPES = ['ventas', 'ingreso', 'barra', 'compradores'] as const;
export type GuestScope = (typeof GUEST_SCOPES)[number];

/** Nombre y una línea de ayuda de cada interruptor (Panel → Accesos del equipo). */
export const GUEST_SCOPE_INFO: Record<GuestScope, { label: string; help: string; sensitive?: boolean }> = {
  ventas: { label: 'Ventas y plata', help: 'Recaudado, entradas vendidas, por día, por tipo de entrada y por pública.' },
  ingreso: { label: 'Ingreso', help: 'Cuánta gente entró, por hora y por puerta. Solo mirar.' },
  barra: { label: 'Barra', help: 'Lo que se vendió y se cobró en la barra. Sin cierres de caja.' },
  compradores: { label: 'Compradores', help: 'Nombre, DNI, mail y teléfono de quienes compraron. Son datos personales.', sensitive: true },
};

export const isGuestScope = (s: unknown): s is GuestScope => typeof s === 'string' && (GUEST_SCOPES as readonly string[]).includes(s);

/** Prende o apaga un interruptor, sin repetidos y siempre en el mismo orden (el mismo que guarda la base). */
export function toggleScope(scopes: readonly GuestScope[], scope: GuestScope, on: boolean): GuestScope[] {
  const next = new Set(scopes);
  if (on) next.add(scope); else next.delete(scope);
  return GUEST_SCOPES.filter((s) => next.has(s));
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const s = (v: unknown) => (v == null ? '' : String(v));
const scopesOf = (v: unknown): GuestScope[] => (Array.isArray(v) ? GUEST_SCOPES.filter((x) => v.includes(x)) : []);

export interface GuestRow { name: string; amount: number; count: number; vip?: boolean }
export interface GuestPoint { t: string; amount: number; count: number }
export interface GuestSales {
  gross: number; outside: number; orders: number; sold: number; quota: number; refunded: number; last: string | null;
  byDay: GuestPoint[]; byType: (GuestRow & { people: number })[]; byPromoter: GuestRow[];
}
export interface GuestDoor {
  sold: number; inside: number; capacity: number | null; entered: number; last15: number; rejected: number; reads: number; offline: number;
  first: string | null; last: string | null; byHour: { t: string; ok: number; rejected: number }[]; byGate: { name: string; ok: number; rejected: number }[];
}
export interface GuestBar {
  total: number; sales: number; cash: number; transfer: number; wallet: number; perks: number; voided: number;
  byBar: GuestRow[]; byProduct: GuestRow[]; byHour: GuestPoint[];
}
export interface GuestView {
  event: { id: string; name: string; startsAt: string; venue: string; status: string; capacity: number };
  scopes: GuestScope[];
  sales?: GuestSales;
  door?: GuestDoor;
  bar?: GuestBar;
}

const rows = (list: unknown): GuestRow[] => (Array.isArray(list) ? list : []).map((x: any) => ({
  name: s(x?.nombre), amount: n(x?.monto), count: n(x?.cantidad), ...(x?.vip != null ? { vip: !!x.vip } : {}),
}));
const points = (list: unknown): GuestPoint[] => (Array.isArray(list) ? list : []).map((p: any) => ({ t: s(p?.t), amount: n(p?.monto), count: n(p?.cantidad) }));

export function parseGuestView(r: any): GuestView {
  const e = r?.event ?? {};
  const view: GuestView = {
    event: { id: s(e.id), name: s(e.name), startsAt: s(e.starts_at), venue: s(e.venue), status: s(e.status), capacity: n(e.capacity) },
    scopes: scopesOf(r?.scopes),
  };
  if (r?.ventas) {
    const v = r.ventas;
    view.sales = {
      gross: n(v.recaudado), outside: n(v.por_fuera), orders: n(v.compras), sold: n(v.vendidas), quota: n(v.cupo), refunded: n(v.devuelto), last: v.ultima ?? null,
      byDay: points(v.por_dia),
      byType: (Array.isArray(v.por_tipo) ? v.por_tipo : []).map((x: any) => ({ name: s(x?.nombre), amount: n(x?.monto), count: n(x?.cantidad), people: n(x?.personas), vip: !!x?.vip })),
      byPromoter: rows(v.por_publica),
    };
  }
  if (r?.ingreso) {
    const d = r.ingreso;
    view.door = {
      sold: n(d.vendidas), inside: n(d.adentro), capacity: d.capacidad == null ? null : n(d.capacidad), entered: n(d.entraron), last15: n(d.ultimos_15),
      rejected: n(d.rechazos), reads: n(d.lecturas), offline: n(d.sin_senal), first: d.primera ?? null, last: d.ultima ?? null,
      byHour: (Array.isArray(d.por_hora) ? d.por_hora : []).map((p: any) => ({ t: s(p?.t), ok: n(p?.entraron), rejected: n(p?.rechazos) })),
      byGate: (Array.isArray(d.por_puesto) ? d.por_puesto : []).map((x: any) => ({ name: s(x?.nombre), ok: n(x?.entraron), rejected: n(x?.rechazos) })),
    };
  }
  if (r?.barra) {
    const b = r.barra;
    view.bar = {
      total: n(b.total), sales: n(b.ventas), cash: n(b.efectivo), transfer: n(b.transferencia), wallet: n(b.saldo), perks: n(b.beneficios), voided: n(b.anuladas),
      byBar: rows(b.por_barra), byProduct: rows(b.por_producto), byHour: points(b.por_hora),
    };
  }
  return view;
}

export interface GuestBuyer { id: string; code: string; name: string; dni: string; email: string; phone: string; at: string; tickets: number; types: string }
export interface GuestBuyersPage { total: number; rows: GuestBuyer[] }

export function parseGuestBuyers(r: any): GuestBuyersPage {
  return {
    total: n(r?.total),
    rows: (Array.isArray(r?.rows) ? r.rows : []).map((x: any) => ({
      id: s(x?.id), code: s(x?.code), name: s(x?.name), dni: s(x?.dni), email: s(x?.email), phone: s(x?.phone), at: s(x?.at), tickets: n(x?.entradas), types: s(x?.tipos),
    })),
  };
}

/** Un invitado en la lista del dueño. */
export interface GuestAccess { userId: string; name: string; email: string; active: boolean; scopes: GuestScope[]; updatedAt: string | null }

export function parseGuestList(r: unknown): GuestAccess[] {
  return (Array.isArray(r) ? r : []).map((x: any) => ({
    userId: s(x?.user_id), name: s(x?.name), email: s(x?.email), active: !!x?.active, scopes: scopesOf(x?.scopes), updatedAt: x?.updated_at ?? null,
  }));
}
