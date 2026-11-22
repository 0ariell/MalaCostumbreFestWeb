/**
 * Vocabulario único de ESTADOS (pedido del dueño, 22/11/2026): la misma palabra y el mismo color en todo el sistema.
 * Sinónimos que se juntaron: Agotado/Agotadas/Entradas agotadas/Sold out/No disponible/Sin stock/Vendida → "Agotada";
 * Venta abierta/Disponible/Activa → "En venta"; Venta cerrada/Pausada/Deshabilitada → "Cerrada"; En preparación → "Borrador";
 * Finalizado → "Terminada"; Pagado/Confirmada/Conciliada/Verificada → "Pagada"; En revisión/Reservada/Pendiente de pago → "Pendiente";
 * Anulado/Rechazado/Vencida → "Anulada". "Devuelta" queda aparte (dice que se devolvió plata).
 * Los chips de TIPO (VIP, Mesa, Voucher, Gratis, Solo se regala, Vendida por fuera) no son estados y no van acá.
 */
export type StatusKey = 'en_venta' | 'proxima' | 'agotada' | 'cerrada' | 'oculta' | 'borrador' | 'terminada'
  | 'pagada' | 'pendiente' | 'anulada' | 'devuelta' | 'usada' | 'archivada';
export type StatusTone = 'ok' | 'warn' | 'bad' | 'vio' | 'neutral';
export const STATUS: Record<StatusKey, { label: string; tone: StatusTone }> = {
  en_venta: { label: 'En venta', tone: 'ok' },
  proxima: { label: 'Próxima', tone: 'vio' },
  agotada: { label: 'Agotada', tone: 'warn' },
  cerrada: { label: 'Cerrada', tone: 'warn' },
  oculta: { label: 'Oculta', tone: 'neutral' },
  borrador: { label: 'Borrador', tone: 'neutral' },
  terminada: { label: 'Terminada', tone: 'neutral' },
  pagada: { label: 'Pagada', tone: 'ok' },
  pendiente: { label: 'Pendiente', tone: 'warn' },
  anulada: { label: 'Anulada', tone: 'bad' },
  devuelta: { label: 'Devuelta', tone: 'neutral' },
  usada: { label: 'Usada', tone: 'neutral' },
  archivada: { label: 'Archivada', tone: 'neutral' },
};
export const statusLabel = (k: StatusKey) => STATUS[k].label;
/** Estado de una fecha (events.status) en el vocabulario único. */
export const EVENT_STATUS_KEY: Record<string, StatusKey> = { en_venta: 'en_venta', pausada: 'cerrada', agotado: 'agotada', finalizado: 'terminada', borrador: 'borrador' };
/** Estado de una compra (orders.status). */
export const ORDER_STATUS_KEY: Record<string, StatusKey> = { pagada: 'pagada', pendiente: 'pendiente', anulada: 'anulada', expirada: 'anulada', reembolsada: 'devuelta' };
