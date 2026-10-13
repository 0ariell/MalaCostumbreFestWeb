import type { DB } from './types';
import { money } from './money';

/**
 * Historial de cambios en castellano. La base guarda {cambios: {campo: [antes, después]}},
 * {nuevo: fila} o {borrado: fila}; acá se arma una frase que entiende cualquiera.
 */
const FIELD: Record<string, string> = {
  name: 'nombre', price: 'precio', quota: 'cupo', service_fee: 'cargo de servicio', address: 'dirección', doors_open: 'apertura de puertas',
  capacity: 'aforo', status: 'estado', bar_credit: 'saldo de barra', max_per_order: 'máximo por compra', description: 'descripción',
  active: 'disponible', tiers: 'escalones', settings: 'ajustes', venue: 'lugar', kind: 'tipo', people_per_unit: 'personas por unidad',
  calc: 'cálculo', beneficiary: 'para', applies_to: 'canal', requires_check_in: 'solo con ingreso', reason: 'motivo', role: 'rol',
  category: 'categoría', starts_at: 'fecha', min_age: 'edad mínima', discount_pct: 'descuento', max_uses: 'usos máximos',
};
const MONEY = new Set(['price', 'service_fee', 'bar_credit']);
const STATUS: Record<string, string> = { borrador: 'borrador', en_venta: 'en venta', agotado: 'agotado', finalizado: 'finalizado' };

function value(field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'vacío';
  if (MONEY.has(field) && typeof v === 'number') return money(v);
  if (field === 'status' && typeof v === 'string') return STATUS[v] ?? v;
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (typeof v === 'object') return 'actualizado';
  return String(v);
}

function subject(entity: string, row: Record<string, any>, db: Pick<DB, 'ticketTypes' | 'profiles'>): string {
  const name = row.name ? `“${row.name}”` : '';
  switch (entity) {
    case 'events': return 'los datos del evento';
    case 'ticket_types': return `la entrada ${name}`.trim();
    case 'batches': {
      const type = db.ticketTypes.find((t) => t.id === row.ticket_type_id)?.name;
      return `la tanda ${name}${type ? ` de ${type}` : ''}`.trim();
    }
    case 'bar_products': return `el producto ${name}`.trim();
    case 'commission_rules': return `la comisión ${name}`.trim();
    case 'coupons': return `el cupón ${row.code ?? ''}`.trim();
    case 'blacklist': return `el bloqueo del DNI ${row.dni ?? ''}${row.name ? ` (${row.name})` : ''}`.trim();
    case 'event_roles': {
      const who = db.profiles.find((p) => p.id === row.user_id)?.name;
      return `el acceso ${row.role ? `de ${row.role}` : ''}${who ? ` de ${who}` : ''}`.trim();
    }
    default: return entity;
  }
}

/** Avisos de pagos (los escribe el servidor). */
const PAYMENT: Record<string, (d: any) => string> = {
  'pago.devuelto': (d) => `Devolvió ${money(Number(d.total) || 0)} por Mercado Pago${d.comprador ? ` a ${d.comprador}` : ''} (pago ${d.mp_payment_id})`,
  'pago.refunded': (d) => `Mercado Pago informó una devolución de ${money(Number(d.total) || 0)}: entradas anuladas (pago ${d.mp_payment_id})`,
  'pago.charged_back': (d) => `Contracargo: el comprador desconoció el pago de ${money(Number(d.total) || 0)} en su tarjeta. Entradas anuladas (pago ${d.mp_payment_id})`,
  'pago.sin_cupo': (d) => `Pagó ${money(Number(d.total) || 0)} con la reserva vencida y no quedaba lugar: hay que devolverlo (pago ${d.mp_payment_id})`,
  'pago.monto_distinto': (d) => `Llegó un pago de ${money(Number(d.monto) || 0)} para una compra de ${money(Number(d.total) || 0)}: no se emitió la entrada, hay que devolverlo (pago ${d.mp_payment_id})`,
};

export function describeAudit(a: { entity: string; action: string; detail: string; entityId?: string }, db: Pick<DB, 'ticketTypes' | 'batches' | 'products' | 'rules' | 'profiles'>): string {
  let d: any;
  try { d = JSON.parse(a.detail); } catch { return a.detail; }   // texto ya legible (datos viejos)
  if (!d || typeof d !== 'object') return a.detail;
  const pay = PAYMENT[a.action];
  if (pay) return pay(d);
  if (d.nuevo) return `Creó ${subject(a.entity, d.nuevo, db)}`;
  if (d.borrado) return `Borró ${subject(a.entity, d.borrado, db)}`;
  if (d.cambios) {
    // Para nombrar lo que cambió se usa el estado actual (si sigue existiendo).
    const current: Record<string, any> =
      a.entity === 'ticket_types' ? { name: db.ticketTypes.find((t) => t.id === a.entityId)?.name } :
      a.entity === 'batches' ? (() => { const b = db.batches.find((x) => x.id === a.entityId); return { name: b?.name, ticket_type_id: b?.ticketTypeId }; })() :
      a.entity === 'bar_products' ? { name: db.products.find((p) => p.id === a.entityId)?.name } :
      a.entity === 'commission_rules' ? { name: db.rules.find((r) => r.id === a.entityId)?.name } : {};
    const parts = Object.entries(d.cambios as Record<string, [unknown, unknown]>).map(([field, [before, after]]) =>
      `${FIELD[field] ?? field}: ${value(field, before)} → ${value(field, after)}`);
    return `Cambió ${subject(a.entity, current, db)}: ${parts.join(', ')}`;
  }
  return a.detail;
}
