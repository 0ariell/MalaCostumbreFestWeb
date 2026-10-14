/**
 * Modelo de dominio. Refleja 1:1 las tablas de supabase/migrations/0001_init.sql
 * (con nombres en camelCase). Si cambiás algo acá, cambialo también en el SQL.
 * Montos en pesos argentinos enteros (sin centavos).
 */

export type ID = string;
export type ISODate = string;

export type Role = 'owner' | 'organizador' | 'rrpp' | 'puerta' | 'barra' | 'cliente';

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
}

export interface EventInfo {
  id: ID;
  name: string;
  date: ISODate;
  venue: string;
  address: string;
  capacity: number;
  doorsOpen: string;
  minAge: number;
  /** pausada = venta cerrada por los dueños (plan 14). */
  status: 'borrador' | 'en_venta' | 'agotado' | 'finalizado' | 'pausada';
}

export type TicketKind = 'general' | 'barra' | 'vip' | 'mesa';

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
  sector?: 'comun' | 'vip';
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
  /** Plan 14: % de comisión del pública (mesas y vouchers). Sin %: cuenta para objetivos. */
  commissionPct?: number | null;
}

export interface Batch {
  id: ID;
  ticketTypeId: ID;
  name: string;
  sortOrder: number;
  price: number;
  /** Cargo por servicio por unidad (configurable; 0 = lo absorbe la producción). */
  serviceFee: number;
  quota: number;
  sold: number;
  /** Reservado por órdenes pendientes de pago (vence a los 15 min). */
  reserved: number;
  opensAt?: ISODate;
  closesAt?: ISODate;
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
}

export interface Promoter {
  userId: ID;
  eventId: ID;
  code: string;
  slug: string;
  guestQuota: number;
  cashLimit: number;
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
  createdAt: ISODate;
  paidAt?: ISODate;
  createdBy: ID;
  mpPaymentId?: string;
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

export interface WalletTxn {
  id: ID;
  walletId: ID;
  amount: number;
  reason: 'credito_inicial' | 'consumo' | 'ajuste';
  barSaleId?: ID;
  at: ISODate;
  by: ID;
}

export type GuestKind = 'free' | 'descuento' | 'free_consumicion';

export interface GuestEntry {
  id: ID;
  eventId: ID;
  promoterId: ID;
  name: string;
  dni: string;
  kind: GuestKind;
  /** HH:MM hasta la que vale (null = toda la noche). */
  validUntil?: string;
  discountPct?: number;
  checkedInAt?: ISODate;
  createdAt: ISODate;
}

export interface CheckIn {
  id: ID;
  eventId: ID;
  ticketId?: ID;
  guestId?: ID;
  direction: 'in' | 'out';
  gate: string;
  deviceId: string;
  scannedBy: ID;
  at: ISODate;
  offline: boolean;
}

export type CashKind = 'venta' | 'rendicion' | 'entrega' | 'ajuste';

/**
 * Libro de efectivo. Circuito: rrpp vende (venta) → rinde al organizador (rendicion)
 * → el organizador entrega al owner (entrega, que concilia las rendiciones).
 */
export interface CashEntry {
  id: ID;
  eventId: ID;
  kind: CashKind;
  amount: number;
  promoterId?: ID;
  organizerId?: ID;
  orderId?: ID;
  reconciled: boolean;
  reconciledBy?: ID;
  at: ISODate;
  by: ID;
  note?: string;
}

export interface BarProduct {
  id: ID;
  eventId: ID;
  name: string;
  /** Categoría de la carta (vodka, gin, botellas, sin_alcohol…). Ver BAR_CATEGORIES. */
  category: string;
  price: number;
  active: boolean;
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
}

export interface CommissionTier { from: number; value: number }

export interface CommissionRule {
  id: ID;
  eventId: ID;
  name: string;
  beneficiary: 'rrpp' | 'organizador';
  /** Alcance: null = todo el evento. La regla más específica gana. */
  ticketTypeId?: ID;
  batchId?: ID;
  promoterId?: ID;
  calc: 'porcentaje' | 'fijo_por_entrada';
  /** Escalones por cantidad de entradas vendidas. El primero debe arrancar en 0. */
  tiers: CommissionTier[];
  appliesTo: 'online' | 'efectivo' | 'ambas';
  /** Solo cuentan entradas que efectivamente ingresaron. */
  requiresCheckIn: boolean;
  active: boolean;
}

export interface Coupon {
  id: ID;
  eventId: ID;
  code: string;
  kind: 'porcentaje' | 'monto';
  value: number;
  maxUses: number;
  uses: number;
  promoterId?: ID;
  active: boolean;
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

export interface Settings {
  mpFeePct: number;
  reservationMinutes: number;
  transferDeadlineHours: number;
  qrRotationSeconds: number;
  /** Plan 14: topes por sector. */
  sectorCapacity?: { comun?: number; vip?: number };
  /** Transferencia bancaria: sin alias, no se ofrece. */
  transferAlias?: string;
  transferHolder?: string;
  transferBank?: string;
  transferCbu?: string;
  transferReservationMinutes?: number;
  /** Apertura programada de la venta (ISO). */
  saleOpensAt?: string;
  /** Objetivos de públicas: escalón más alto o acumulados; contar pagadas o ingresadas. */
  goalMode?: 'mayor' | 'acumulado';
  goalBasis?: 'pagadas' | 'ingresadas';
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
  walletTxns: WalletTxn[];
  guests: GuestEntry[];
  checkins: CheckIn[];
  cash: CashEntry[];
  products: BarProduct[];
  barSales: BarSale[];
  rules: CommissionRule[];
  coupons: Coupon[];
  blacklist: BlacklistEntry[];
  audit: AuditEntry[];
  /** Invitaciones al equipo (solo las ve el owner). */
  invitations: EventInvitation[];
  settings: Settings;
}

export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (error: string): Result<never> => ({ ok: false, error });

/** Categorías de la carta, en el orden en que se muestran (las que no estén acá van al final). */
export const BAR_CATEGORIES: { id: string; label: string }[] = [
  { id: 'promos', label: 'Promos' }, { id: 'tragos', label: 'Tragos' }, { id: 'vodka', label: 'Vodka' }, { id: 'gin', label: 'Gin' },
  { id: 'ron', label: 'Ron' }, { id: 'aperitivos', label: 'Aperitivos' }, { id: 'cervezas', label: 'Cervezas' }, { id: 'shots', label: 'Shots' },
  { id: 'sin_alcohol', label: 'Sin alcohol' }, { id: 'espumantes', label: 'Espumantes y vinos' }, { id: 'botellas', label: 'Botellas' },
  { id: 'botellas_x2', label: 'Botellas x2' },
];
export const barCategoryLabel = (id: string) => BAR_CATEGORIES.find((c) => c.id === id)?.label ?? id.replace(/_/g, ' ');
