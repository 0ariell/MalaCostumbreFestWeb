/**
 * Usuarios registrados (solo dueños): cada cuenta creada en la web y qué tiene en esta fiesta.
 * El servidor arma la lista; acá se lee, se filtra y se resume en palabras simples.
 */
export type Vibe = 'cornudo' | 'infiel';
export const VIBE_LABEL: Record<Vibe, string> = { cornudo: 'Cornudo', infiel: 'Infiel' };
export interface PersonTicket { type: string; status: 'valida' | 'usada' | string; holder: string }
export interface Person {
  id: string; name: string; email: string; dni: string | null; phone: string | null; birthDate: string | null;
  news: boolean; createdAt: string; lastSignIn: string | null; verified: boolean;
  purchases: number; spent: number; lastPurchase: string | null; pending: number; refunded: number;
  tickets: number; inside: number; ticketList: PersonTicket[]; balance: number | null;
  gifts: number; giftList: string[]; roles: string[];
  /** Lo que eligió al comprar: cornudo o infiel (null si nunca eligió). */
  vibe: Vibe | null; blocked: boolean; lastVisit: string | null; views: number;
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function parsePeople(rows: unknown): Person[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => r && typeof r === 'object' && typeof r.id === 'string').map((r: any) => ({
    id: r.id, name: str(r.nombre) ?? 'Sin nombre', email: str(r.email) ?? '', dni: str(r.dni), phone: str(r.telefono), birthDate: str(r.nacimiento),
    news: !!r.novedades, createdAt: str(r.alta) ?? '', lastSignIn: str(r.ultimo_ingreso), verified: !!r.verificado,
    purchases: num(r.compras), spent: num(r.gastado), lastPurchase: str(r.ultima_compra), pending: num(r.pendientes), refunded: num(r.devueltas),
    tickets: num(r.entradas), inside: num(r.adentro),
    ticketList: Array.isArray(r.detalle) ? r.detalle.map((t: any) => ({ type: str(t?.tipo) ?? 'Entrada', status: str(t?.estado) ?? 'valida', holder: str(t?.titular) ?? '' })) : [],
    balance: r.saldo == null ? null : num(r.saldo), gifts: num(r.regalos),
    giftList: Array.isArray(r.regalos_detalle) ? r.regalos_detalle.filter((g: unknown) => typeof g === 'string') : [],
    vibe: r.bando === 'cornudo' || r.bando === 'infiel' ? r.bando : null,
    roles: Array.isArray(r.roles) ? r.roles.filter((x: unknown) => typeof x === 'string') : [],
    blocked: !!r.bloqueado, lastVisit: str(r.ultima_visita), views: num(r.vistas),
  }));
}

/** Tiene entrada: compró, se la pasaron o la reclamó con un regalo. */
export const hasTicket = (p: Person) => p.tickets > 0;

export type PeopleFilter = 'todos' | 'con-entrada' | 'sin-entrada' | 'pendiente' | 'regalos' | 'cornudos' | 'infieles' | 'equipo';
export const PEOPLE_FILTERS: { id: PeopleFilter; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'con-entrada', label: 'Con entrada' },
  { id: 'sin-entrada', label: 'Sin entrada' },
  { id: 'pendiente', label: 'Pago pendiente' },
  { id: 'regalos', label: 'Con regalos' },
  { id: 'cornudos', label: 'Cornudos' },
  { id: 'infieles', label: 'Infieles' },
  { id: 'equipo', label: 'Equipo' },
];
const MATCH: Record<PeopleFilter, (p: Person) => boolean> = {
  todos: () => true,
  'con-entrada': hasTicket,
  'sin-entrada': (p) => !hasTicket(p) && !p.roles.length,
  pendiente: (p) => p.pending > 0 && !hasTicket(p),
  regalos: (p) => p.gifts > 0,
  cornudos: (p) => p.vibe === 'cornudo',
  infieles: (p) => p.vibe === 'infiel',
  equipo: (p) => p.roles.length > 0,
};

export type PeopleSort = 'recientes' | 'gastado' | 'visita' | 'nombre';
export const PEOPLE_SORTS: { id: PeopleSort; label: string }[] = [
  { id: 'recientes', label: 'Más nuevos' }, { id: 'gastado', label: 'Más gastaron' }, { id: 'visita', label: 'Última visita' }, { id: 'nombre', label: 'Nombre' },
];

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function filterPeople(list: Person[], filter: PeopleFilter, q = '', sort: PeopleSort = 'recientes'): Person[] {
  const term = fold(q.trim());
  const out = list.filter((p) => MATCH[filter](p) && (!term || fold(`${p.name} ${p.email} ${p.dni ?? ''} ${p.phone ?? ''}`).includes(term)));
  const time = (s: string | null) => (s ? Date.parse(s) || 0 : 0);
  const by: Record<PeopleSort, (a: Person, b: Person) => number> = {
    recientes: (a, b) => time(b.createdAt) - time(a.createdAt),
    gastado: (a, b) => b.spent - a.spent || b.tickets - a.tickets,
    visita: (a, b) => time(b.lastVisit ?? b.lastSignIn) - time(a.lastVisit ?? a.lastSignIn),
    nombre: (a, b) => a.name.localeCompare(b.name, 'es'),
  };
  return out.sort(by[sort]);
}

export interface PeopleSummary { total: number; withTicket: number; withoutTicket: number; pending: number; team: number; newThisWeek: number; news: number; conversion: number }

/** Los números de arriba. "Sin entrada" no cuenta al equipo: no son clientes que falten convencer. */
export function summarizePeople(list: Person[], now = Date.now()): PeopleSummary {
  const week = now - 7 * 864e5;
  const clients = list.filter((p) => !p.roles.length);
  const withTicket = list.filter(hasTicket).length;
  const clientsWith = clients.filter(hasTicket).length;
  return {
    total: list.length, withTicket, withoutTicket: clients.length - clientsWith,
    pending: list.filter(MATCH.pendiente).length, team: list.length - clients.length,
    newThisWeek: list.filter((p) => Date.parse(p.createdAt) >= week).length,
    news: list.filter((p) => p.news).length,
    conversion: clients.length ? clientsWith / clients.length : 0,
  };
}

export const ROLE_LABEL: Record<string, string> = { owner: 'Dueño', organizador: 'Organizador', rrpp: 'Pública', puerta: 'Puerta', barra: 'Barra', invitado: 'Invitado' };
