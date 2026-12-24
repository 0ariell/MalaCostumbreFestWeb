/**
 * Modelo de dominio. Refleja las tablas de la base (supabase/migrations/00000000000000_baseline.sql)
 * (con nombres en camelCase). Si cambiás algo acá, cambialo también en el SQL.
 * Montos en pesos argentinos enteros (sin centavos).
 */

export type ID = string;
export type ISODate = string;

/** 'invitado': solo mira los datos de UNA fecha que un dueño le prendió (ventas, ingreso, barra, compradores). */
export type Role = 'owner' | 'organizador' | 'rrpp' | 'puerta' | 'barra' | 'cliente' | 'invitado';

export interface Profile {
  id: ID;
  name: string;
  email: string;
  dni: string;
  phone?: string;
  birthDate?: string;
}

/** Rol de un usuario dentro de un evento. Un usuario puede tener varios. */
export interface EventRole {
  userId: ID;
  eventId: ID;
  role: Role;
  /** Para rrpp: el organizador al que responde. */
  parentId?: ID;
  active: boolean;
  /** Para barra: encargado (retira plata de las cajas y resuelve pedidos para deshacer ventas). */
  barLead?: boolean;
}

export interface EventInfo {
  id: ID;
  name: string;
  date: ISODate;
  endsAt?: ISODate | null;
  venue: string;
  address: string;
  capacity: number;
  doorsOpen: string;
  minAge: number;
  /** pausada = venta cerrada por los dueños (plan 14). */
  status: 'borrador' | 'en_venta' | 'agotado' | 'finalizado' | 'pausada';
}

export type TicketKind = 'general' | 'barra' | 'vip' | 'mesa';

/** Clase de adicional: bus (al subir), estacionamiento (al entrar con el auto) o retiro (al entregarlo). */
export type ExtraKind = 'bus' | 'estacionamiento' | 'retiro';
/** "Elegí tu prenda": una elección obligatoria de una entrada, entre adicionales de la misma fecha. */
export interface ChoiceRule { id: string; title: string; pick: number; per: 'entrada' | 'persona'; included: boolean; options: ID[] }

export interface TicketType {
  id: ID;
  eventId: ID;
  name: string;
  kind: TicketKind;
  description: string;
  /** Personas que entran con una unidad (mesa x6 = 6). */
  peoplePerUnit: number;
  /** Crédito de barra incluido por unidad. */
  barCredit: number;
  maxPerOrder: number;
  sortOrder: number;
  /** Plan 14: sector con tope propio (sala común 300 / VIP 100). */
  /** 'extra' (decisión 023): adicional, no entrada. No ocupa aforo, no suma premios y no pasa la puerta. */
  sector?: 'comun' | 'vip' | 'extra';
  /** Solo adicionales: dónde se controla su QR. */
  extraKind?: ExtraKind | null;
  /** Solo entradas: lo que hay que elegir sí o sí al comprarla. */
  choices?: ChoiceRule[];
  /** Da acceso al VIP (la puerta lo muestra). */
  vip?: boolean;
  /** false = oculto (no se vende ni se muestra). */
  active?: boolean;
  /** false = solo se regala desde Beneficios. */
  sellable?: boolean;
  /** true = un QR por compra que hace entrar a todo el grupo. */
  groupPass?: boolean;
  /** Detalle corto (mesas: "Sillón", "2 mesas y lugar privado"). */
  detail?: string;
  /** Ícono decorativo de la card VIP; null = sin ícono. */
  cardIcon?: string | null;
  /** Plan 14: % de comisión del pública (mesas y vouchers). Sin %: cuenta para objetivos. */
  commissionPct?: number | null;
  /** Fecha de archivado. Conserva ventas y entradas, y permite reutilizar el nombre. */
  archivedAt?: ISODate | null;
  /** Mesa vendida por fuera de la web: figura vendida y no se puede comprar (lo frena la base). */
  soldOutside?: boolean;
  /** Mesas y vouchers: true = en los links de venta se puede cobrar una seña; false = se paga completo (lo frena la base). */
  allowDeposit?: boolean;
}

export interface Batch {
  id: ID;
  ticketTypeId: ID;
  name: string;
  /** Texto visible debajo del nombre en la web; vacío = no se muestra. */
  description?: string;
  sortOrder: number;
  price: number;
  /** Cargo por servicio por unidad (configurable; 0 = lo absorbe la producción). */
  serviceFee: number;
  quota: number;
  sold: number;
  /** Reservado por órdenes pendientes de pago (vence a los 15 min). */
  reserved: number;
  /** De lo reservado, cuántos son lugares guardados para premios ganados y regalos (decisión 024). */
  held?: number;
  opensAt?: ISODate | null;
  /** Se vende hasta esta hora (ej. el bus, antes de salir). */
  closesAt?: ISODate | null;
  /** Plan 14: tanda gratis (no se cobra; requiere cuenta; tope por DNI). */
  free?: boolean;
  /** Consumición por unidad de esta tanda (si falta, vale la del tipo). */
  barCredit?: number | null;
  /** Hora límite de ingreso (HH:MM de la noche). */
  entryUntil?: string | null;
  /** Tope por persona (tandas gratis: 1). */
  maxPerDni?: number | null;
}

/** "Este mail tiene este rol": se activa al registrarse (o al instante si ya tiene cuenta). */
export interface EventInvitation {
  id: ID;
  eventId: ID;
  email: string;
  name: string;
  role: Role;
  parentId?: ID | null;
  createdBy?: ID;
  createdAt: ISODate;
  acceptedAt?: ISODate | null;
  acceptedUser?: ID | null;
  /** Se retiró antes de ser aceptada (por ejemplo, al finalizar el evento). */
  revokedAt?: ISODate | null;
}

export interface Promoter {
  userId: ID;
  eventId: ID;
  code: string;
  slug: string;
  /** Puede vender entradas, mesas y vouchers. */
  canSell: boolean;
}

export type Channel = 'online' | 'efectivo' | 'puerta';
export type OrderStatus = 'pendiente' | 'pagada' | 'expirada' | 'reembolsada' | 'anulada';

export interface Order {
  id: ID;
  eventId: ID;
  buyerId: ID;
  buyerName: string;
  buyerDni: string;
  buyerEmail: string;
  promoterId?: ID;
  couponCode?: string;
  channel: Channel;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  fees: number;
  total: number;
  /** Valor completo de una reserva con seña; total es el primer cobro. */
  contractTotal?: number | null;
  balancePaid?: number;
  balancePayMethod?: 'efectivo' | 'transferencia' | null;
  /** Límite real para completar una compra señada. */
  balanceDueAt?: ISODate | null;
  createdAt: ISODate;
  paidAt?: ISODate;
  createdBy: ID;
  mpPaymentId?: string;
  /** Preferencia de Mercado Pago: con ella se retoma el pago de una compra pendiente. */
  mpPreferenceId?: string | null;
  /** Plan 14: cómo se pagó. */
  payMethod?: 'mp' | 'transferencia' | 'gratis' | 'beneficio' | 'efectivo';
  /** Código corto para el concepto de la transferencia (MC-12345). */
  shortCode?: string;
  /** El comprador avisó que transfirió. */
  transferReportedAt?: ISODate | null;
  reservedUntil?: ISODate | null;
  vibe?: 'cornudo' | 'infiel' | null;
}

export interface OrderItem {
  batchId: ID;
  ticketTypeId: ID;
  quantity: number;
  unitPrice: number;
  unitFee: number;
}

export type TicketStatus = 'valida' | 'usada' | 'anulada';

export interface Ticket {
  id: ID;
  orderId: ID;
  eventId: ID;
  ticketTypeId: ID;
  batchId: ID;
  ownerId?: ID;
  holderName: string;
  holderDni: string;
  holderEmail?: string;
  /** Secreto para firmar el QR. En producción vive en la tabla ticket_secrets (sin acceso por API). */
  qrSecret: string;
  status: TicketStatus;
  walletId?: ID;
  /** Mesas: titular o invitado. */
  seatRole?: 'titular' | 'invitado';
  promoterId?: ID;
  usedAt?: ISODate;
  transfers: number;
  /** Grupo: id de la entrada del titular (su QR hace entrar a todo el grupo). */
  passId?: ID;
}

export interface Wallet {
  id: ID;
  eventId: ID;
  label: string;
  initial: number;
  balance: number;
}

export interface BarProduct {
  id: ID;
  eventId: ID;
  name: string;
  /** Categoría de la carta (vodka, gin, botellas, sin_alcohol…). Ver BAR_CATEGORIES. */
  category: string;
  price: number;
  active: boolean;
  /** Se cuentan las unidades al abrir y al cerrar para detectar faltantes. */
  trackStock?: boolean;
  /** Unidades físicas que gasta cada venta (una "botella x2" gasta 2). */
  stockUnits?: number;
}

export interface BarSale {
  id: ID;
  eventId: ID;
  station: string;
  items: { productId: ID; quantity: number; unitPrice: number }[];
  total: number;
  fromWallet: number;
  walletId?: ID;
  paidExtra: number;
  extraMethod?: 'efectivo' | 'qr_mp';
  at: ISODate;
  by: ID;
  /** Si la venta se deshizo. */
  voidedAt?: ISODate | null;
}

export interface BlacklistEntry { dni: string; name: string; reason: string; at: ISODate; by: ID }

export interface AuditEntry {
  id: ID;
  at: ISODate;
  actorId: ID;
  actorName: string;
  action: string;
  entity: string;
  entityId?: ID;
  detail: string;
}

/**
 * Plano del lugar tal como está guardado (F6.3). Se lee siempre con `sanitizePlan` (venuePlan.ts): puede venir de una
 * versión vieja de la web o con datos de más.
 */
export type VenuePlan = import('./venuePlan').Plan | Record<string, unknown>;

export interface Settings {
  venuePlan?: VenuePlan | null;
  mpFeePct: number;
  reservationMinutes: number;
  transferDeadlineHours: number;
  qrRotationSeconds: number;
  /** Hora argentina hasta la que se mantiene una mesa señada. */
  depositDueTime?: string;
  /** Plan 14: topes por sector. */
  sectorCapacity?: { comun?: number; vip?: number };
  /** Transferencia bancaria: sin alias, no se ofrece. */
  transferAlias?: string;
  transferHolder?: string;
  transferBank?: string;
  transferCbu?: string;
  transferReservationMinutes?: number;
  /** Compatibilidad con el archivado anterior; los nuevos usan TicketType.archivedAt. */
  archivedTypes?: string[];
  /** Apertura programada de la venta (ISO). */
  saleOpensAt?: string;
  /** Objetivos de públicas: escalón más alto o acumulados; contar pagadas o ingresadas. */
  goalMode?: 'mayor' | 'acumulado';
  goalBasis?: 'pagadas' | 'ingresadas';
  /** Pantalla pública de espera, controlada desde el panel por owners. */
  siteGateEnabled?: boolean;
  siteGateUntil?: string | null;
  /** Imagen de portada de la fecha (tarjeta de "¿Qué fecha?" y, más adelante, la web). */
  cover?: string;
  /** ¿Manejamos la barra en esta fecha? (false: la maneja el lugar y todo lo de barra se oculta). Sin dato = sí. */
  barEnabled?: boolean;
  /** ¿Manejamos la puerta en esta fecha? Sin dato = sí. */
  doorEnabled?: boolean;
  /** Web: mostrar cuántas quedan de la tanda a la venta ("Quedan 19 QR disponibles"). Sin dato = no. */
  showRemaining?: boolean;
  /** Oculta en la web (se cambia desde ¿Qué fecha?; la venta y el equipo no cambian). */
  webHidden?: boolean;
}

/** Estado completo de un evento. En producción, cada propiedad es una tabla. */
export interface DB {
  version: number;
  event: EventInfo;
  profiles: Profile[];
  roles: EventRole[];
  ticketTypes: TicketType[];
  batches: Batch[];
  promoters: Promoter[];
  orders: Order[];
  tickets: Ticket[];
  wallets: Wallet[];
  products: BarProduct[];
  barSales: BarSale[];
  blacklist: BlacklistEntry[];
  audit: AuditEntry[];
  /** Invitaciones al equipo (solo las ve el owner). */
  invitations: EventInvitation[];
  settings: Settings;
}

/** `code`: código estable del error de la base (MC###, ver docs/errores.md) para decidir sin leer el texto. */
export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string; code?: string };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (error: string, code?: string): Result<never> => (code ? { ok: false, error, code } : { ok: false, error });

/** Categorías de la carta, en el orden en que se muestran (las que no estén acá van al final). */
/** Secciones de la carta, en el orden en que se ven en la barra (una columna cada una). */
export const BAR_CATEGORIES: { id: string; label: string }[] = [
  { id: 'tragos', label: 'Tragos' }, { id: 'promos', label: 'Promos' }, { id: 'combos', label: 'Combos' }, { id: 'botellas', label: 'Botellas' },
  { id: 'cervezas', label: 'Cervezas' }, { id: 'shots', label: 'Shots' }, { id: 'sin_alcohol', label: 'Sin alcohol' },
];
/** Nombres de secciones viejas (antes había una por bebida base): por si queda algún producto sin pasar. */
const OLD_CATEGORIES: Record<string, string> = { vodka: 'Vodka', gin: 'Gin', ron: 'Ron', aperitivos: 'Aperitivos', espumantes: 'Espumantes y vinos', botellas_x2: 'Botellas x2' };
export const barCategoryLabel = (id: string) => BAR_CATEGORIES.find((c) => c.id === id)?.label ?? OLD_CATEGORIES[id] ?? id.replace(/_/g, ' ');
