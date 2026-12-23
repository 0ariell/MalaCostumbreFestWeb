import type { ID } from '@/lib/domain/types';

/** Tipos que comparten la compra online y el panel (los métodos están en supabase/commands.ts). */
export interface PurchaseInput {
  /** choices: lo elegido con esa entrada (decisión 023). */
  items: { ticketTypeId: ID; quantity: number; choices?: { rule: string; ticketTypeId: ID; quantity: number }[] }[];
  buyer: { name: string; dni: string; email: string };
  promoterCode?: string;
  couponCode?: string;
  salesLinkToken?: string;
  expectedTotal?: number;
  /** Plan 14: medio de pago (las compras gratis no lo usan). */
  method?: 'mp' | 'transferencia';
  /** ¿Cornudo o infiel? (opcional). */
  vibe?: 'cornudo' | 'infiel';
}

/** Datos para pagar por transferencia (los devuelve el servidor). */
export interface TransferInfo { code: string; total: number; reservedUntil: string; alias: string; holder?: string; bank?: string; cbu?: string }

/** Estado de una compra propia (la pantalla de resultado lo consulta). */
export interface OrderStatusInfo { status: string; total: number; buyerEmail: string; payMethod?: string; mpPaid?: boolean; shortCode?: string; reservedUntil?: string | null; transferReportedAt?: string | null; contractTotal?: number | null; balancePaid?: number; balanceDueAt?: string | null }

/** Resultado de iniciar la compra: link de Mercado Pago, compra gratis ya confirmada o datos de transferencia. */
export interface CheckoutStart { orderId: ID; initPoint?: string; free?: boolean; transfer?: TransferInfo }

/** Pago que entró sin entrada y hay que devolver. */
export interface RefundPending { orderId: ID; paymentId: string; reason: 'sin_cupo' | 'monto_distinto' | 'duplicado' | 'sin_entrada'; amount: number; buyerName: string; at: string }
