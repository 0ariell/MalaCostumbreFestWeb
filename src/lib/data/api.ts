import type { BarSale, Batch, CommissionRule, EventInfo, GuestKind, ID, Order, Result, Role, Settings, TicketType } from '@/lib/domain/types';
import type { ScanResult } from '@/lib/domain/access';

/**
 * Contrato entre la interfaz y el backend. La interfaz SOLO habla con esto.
 *   - Prototipo: src/lib/data/mock/commands.ts (localStorage)
 *   - Producción: src/lib/data/supabase/commands.ts (RPC de Postgres + Edge Functions)
 * Cada método indica entre corchetes la RPC/función que lo implementa en producción.
 */
export interface PurchaseInput {
  items: { ticketTypeId: ID; quantity: number }[];
  buyer: { name: string; dni: string; email: string };
  promoterCode?: string;
  couponCode?: string;
  /** Plan 14: medio de pago (las compras gratis no lo usan). */
  method?: 'mp' | 'transferencia';
  /** ¿Cornudo o infiel? (opcional). */
  vibe?: 'cornudo' | 'infiel';
}

/** Datos para pagar por transferencia (los devuelve el servidor). */
export interface TransferInfo { code: string; total: number; reservedUntil: string; alias: string; holder?: string; bank?: string; cbu?: string }

/** Resultado de iniciar la compra: link de Mercado Pago, compra gratis ya confirmada o datos de transferencia. */
/** Estado de una compra propia (la pantalla de resultado lo consulta). */
export interface OrderStatusInfo { status: string; total: number; buyerEmail: string; payMethod?: string; shortCode?: string; reservedUntil?: string | null; transferReportedAt?: string | null }

export interface CheckoutStart { orderId: ID; initPoint?: string; free?: boolean; transfer?: TransferInfo }

export interface ScanOutcome {
  result: ScanResult;
  walletBalance?: number;
  promoterName?: string;
  typeName?: string;
  batchName?: string;
}

/** Pago que entró sin entrada y hay que devolver. */
export interface RefundPending { orderId: ID; paymentId: string; reason: 'sin_cupo' | 'monto_distinto'; amount: number; buyerName: string; at: string }

export interface Api {
  // Autenticación [Supabase Auth]
  /** captchaToken: token de Cloudflare Turnstile cuando el anti-bots está activo (TURNSTILE_SITE_KEY). */
  loginWithEmail(email: string, password: string, captchaToken?: string): Promise<Result<{ home: string }>>;
  loginAsDemo(userId: ID): Promise<Result<{ home: string }>>;
  register(input: { name: string; dni: string; email: string; password: string; birthDate: string; phone?: string; captchaToken?: string }): Promise<Result<{ home: string }>>;
  logout(): Promise<void>;

  // Compra online [rpc create_order → edge mp-create-preference → edge mp-webhook]
  createOrder(input: PurchaseInput): Promise<Result<Order>>;
  /** Compra online real: crea la orden en el servidor y devuelve el link de Mercado Pago. */
  startCheckout(input: PurchaseInput): Promise<Result<CheckoutStart>>;
  orderStatus(orderId: ID): Promise<Result<OrderStatusInfo>>;
  /** Claves de las entradas propias, para el QR. */
  ticketSecrets(): Promise<Result<Record<ID, string>>>;
  /** En producción esto lo hace el webhook de Mercado Pago, nunca el navegador. */
  simulatePayment(orderId: ID, outcome: 'aprobado' | 'rechazado'): Promise<Result<Order>>;

  // Cliente [rpc transfer_ticket]
  transferTicket(ticketId: ID, to: { name: string; email: string; dni: string }): Promise<Result>;

  // Públicas [rpc cash_sale, rpc add_guest, rpc remove_guest]
  cashSale(input: { ticketTypeId: ID; quantity: number; name: string; dni: string; email: string }): Promise<Result<Order>>;
  addGuest(input: { name: string; dni: string; kind: GuestKind }): Promise<Result>;
  removeGuest(guestId: ID): Promise<Result>;

  // Organizador [rpc receive_cash, rpc invite_user]
  receiveCash(promoterId: ID, amount: number): Promise<Result>;
  invitePromoter(input: { name: string; email: string }): Promise<Result<{ slug: string }>>;

  // Owner [rpc reconcile_cash, update_batch, ...]
  reconcileCash(cashEntryId: ID): Promise<Result>;
  /** Deja anotado el acceso; `applied` = ya tenía cuenta y quedó activo al instante. */
  inviteUser(input: { name: string; email: string; role: Role; parentId?: ID }): Promise<Result<{ applied: boolean }>>;
  cancelInvitation(id: ID): Promise<Result>;
  setUserActive(userId: ID, active: boolean): Promise<Result>;
  setRoleParent(userId: ID, parentId: ID | null): Promise<Result>;
  updatePromoter(userId: ID, patch: { guestQuota?: number; cashLimit?: number }): Promise<Result>;
  deleteTicketType(id: ID): Promise<Result>;
  deleteBatch(id: ID): Promise<Result>;
  deleteProduct(id: ID): Promise<Result>;
  deleteRule(id: ID): Promise<Result>;
  /** Copia completa del evento para guardar fuera de Supabase (solo owner). */
  backupExport(): Promise<Result<unknown>>;
  updateEvent(patch: Partial<Pick<EventInfo, 'name' | 'venue' | 'address' | 'capacity' | 'doorsOpen' | 'status'>>): Promise<Result>;
  updateTicketType(id: ID, patch: Partial<Pick<TicketType, 'name' | 'description' | 'barCredit' | 'maxPerOrder'>>): Promise<Result>;
  /** Crea un tipo de entrada con su primera tanda (sin tanda no se puede vender). */
  createTicketType(input: Pick<TicketType, 'name' | 'kind' | 'description' | 'peoplePerUnit' | 'barCredit' | 'maxPerOrder'>, first: Pick<Batch, 'name' | 'price' | 'quota' | 'serviceFee'>): Promise<Result>;
  createBatch(ticketTypeId: ID, input: Pick<Batch, 'name' | 'price' | 'quota' | 'serviceFee'>): Promise<Result>;
  updateBatch(id: ID, patch: Partial<Pick<Batch, 'price' | 'quota' | 'serviceFee' | 'name'>>): Promise<Result>;
  saveRule(rule: CommissionRule): Promise<Result>;
  updateSettings(patch: Partial<Settings>): Promise<Result>;
  updateProduct(id: ID, patch: { price?: number; active?: boolean }): Promise<Result>;
  createProduct(input: { name: string; category: string; price: number }): Promise<Result>;
  blockDni(input: { dni: string; name: string; reason: string }): Promise<Result>;
  unblockDni(dni: string): Promise<Result>;
  /** Online: devolución total por Mercado Pago (función devolver-pago). paymentId: un pago que entró sin entrada. */
  refundOrder(orderId: ID, paymentId?: string): Promise<Result>;
  refundsPending(): Promise<Result<RefundPending[]>>;
  resendTicket(ticketId: ID): Promise<Result>;

  // Puerta [rpc check_in, rpc admit_guest, sync offline]
  scan(raw: string, opts: { gate: string; offline: boolean }): Promise<ScanOutcome>;
  admitTicket(ticketId: ID, opts: { gate: string; offline: boolean }): Promise<ScanOutcome>;
  admitGuest(guestId: ID, opts: { gate: string; offline: boolean; hhmm: string }): Promise<Result<{ name: string; detail: string }>>;
  syncOffline(): Promise<number>;

  // Barra [rpc bar_charge]
  barCharge(input: { walletId?: ID; items: { productId: ID; quantity: number }[]; extraMethod: 'efectivo' | 'qr_mp'; station: string }): Promise<Result<BarSale>>;

  // Demo
  resetDemo(): Promise<void>;
}
