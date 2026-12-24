import type { DB } from './types';
import { money } from './money';

/**
 * Historial de cambios en castellano. La base guarda {cambios: {campo: [antes, después]}},
 * {nuevo: fila} o {borrado: fila}; acá se arma una frase que entiende cualquiera.
 */
const FIELD: Record<string, string> = {
  name: 'nombre', price: 'precio', quota: 'cupo', service_fee: 'cargo de servicio', address: 'dirección', doors_open: 'apertura de puertas',
  capacity: 'aforo', status: 'estado', bar_credit: 'saldo de barra', max_per_order: 'máximo por persona', description: 'descripción',
  active: 'disponible', tiers: 'escalones', settings: 'ajustes', venue: 'lugar', kind: 'tipo', people_per_unit: 'personas por unidad',
  calc: 'cálculo', beneficiary: 'para', applies_to: 'canal', requires_check_in: 'solo con ingreso', reason: 'motivo', role: 'rol',
  category: 'categoría', starts_at: 'fecha', min_age: 'edad mínima', discount_pct: 'descuento', max_uses: 'usos máximos',
  commission_pct: 'comisión de la pública', sector: 'sector', vip: 'acceso VIP', sellable: 'se vende', group_pass: 'un QR por grupo',
  detail: 'detalle', free: 'gratis', entry_until: 'entra hasta', max_per_dni: 'tope por DNI', sort_order: 'orden',
  closes_at: 'se vende hasta', opens_at: 'se vende desde',
};
/** Ajustes del evento (events.settings): se nombra cada uno que cambió, no el objeto entero. */
const SETTING: Record<string, string> = {
  mp_fee_pct: 'comisión de Mercado Pago', reservation_minutes: 'reserva durante el pago', transfer_deadline_hours: 'límite para transferir',
  qr_rotation_seconds: 'rotación del QR', sector_capacity: 'lugares por sector', transfer_alias: 'alias', transfer_holder: 'titular',
  transfer_bank: 'banco', transfer_cbu: 'CBU', transfer_reservation_minutes: 'reserva por transferencia', sale_opens_at: 'apertura programada',
  goal_mode: 'objetivos', goal_basis: 'para cobrar cuentan',
};
const UNIT: Record<string, string> = { mp_fee_pct: '%', commission_pct: '%', reservation_minutes: ' min', transfer_reservation_minutes: ' min', transfer_deadline_hours: ' h', qr_rotation_seconds: ' s' };
const WORDS: Record<string, string> = { comun: 'sala común', vip: 'VIP', mayor: 'se paga el más alto', suma: 'se suman', pagadas: 'las pagadas', ingresadas: 'las ingresadas' };
/** Más de esto en una sola frase no se lee: el resto se resume. */
const MAX_PARTS = 3;
const MONEY = new Set(['price', 'service_fee', 'bar_credit']);
const STATUS: Record<string, string> = { borrador: 'borrador', en_venta: 'en venta', pausada: 'venta cerrada', programada: 'apertura programada', agotado: 'agotado', finalizado: 'terminada' };

function value(field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'vacío';
  if (MONEY.has(field) && typeof v === 'number') return money(v);
  if (field === 'status' && typeof v === 'string') return STATUS[v] ?? v;
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (field === 'sector_capacity' && typeof v === 'object') {
    const c = v as Record<string, unknown>;
    return Object.entries(c).map(([k, n]) => `${WORDS[k] ?? k} ${n}`).join(' · ') || 'vacío';
  }
  if (['sale_opens_at', 'closes_at', 'opens_at'].includes(field) && typeof v === 'string') return new Date(v).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
  if (typeof v === 'object') return 'actualizado';
  if (typeof v === 'string' && WORDS[v]) return WORDS[v]!;
  return `${v}${UNIT[field] ?? ''}`;
}

/** "campo: antes → después" para cada cambio; los ajustes se abren en cada clave que cambió. */
function changeParts(cambios: Record<string, [unknown, unknown]>): string[] {
  return Object.entries(cambios).flatMap(([field, [before, after]]) => {
    if (field === 'settings' && before && after && typeof before === 'object' && typeof after === 'object') {
      const b = before as Record<string, unknown>, a = after as Record<string, unknown>;
      return [...new Set([...Object.keys(b), ...Object.keys(a)])]
        .filter((k) => JSON.stringify(b[k] ?? null) !== JSON.stringify(a[k] ?? null))
        .map((k) => `${SETTING[k] ?? k}: ${value(k, b[k])} → ${value(k, a[k])}`);
    }
    return [`${FIELD[field] ?? field}: ${value(field, before)} → ${value(field, after)}`];
  });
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
  'liquidacion.pago': (d) => `Registró un pago de ${money(Number(d.monto) || 0)} a una pública (debía ${money(Number(d['debía']) || 0)})`,
  'pago.sin_cupo': (d) => `Pagó ${money(Number(d.total) || 0)} con la reserva vencida y no quedaba lugar: hay que devolverlo (pago ${d.mp_payment_id})`,
  'pago.monto_distinto': (d) => `Llegó un pago de ${money(Number(d.monto) || 0)} para una compra de ${money(Number(d.total) || 0)}: no se emitió la entrada, hay que devolverlo (pago ${d.mp_payment_id})`,
};

/** Avisos de la barra (los escribe el servidor). */
const MESA: Record<string, (d: any) => string> = {
  'mesa.vendida_por_fuera': (d) => `Marcó la mesa ${d.mesa ?? ''} como vendida por fuera de la web${d.nota ? ` (${d.nota})` : ''}`,
  'entradas.orden': (d) => `Cambió el orden de las entradas: ${Array.isArray(d.orden) ? d.orden.join(' · ') : ''}`,
  'mesa.a_la_venta': (d) => `Volvió a poner a la venta la mesa ${d.mesa ?? ''}${d.nota ? ` (${d.nota})` : ''}`,
};

/** Borrados desde el panel (DESIGN.md "CRUD + archivar"): para siempre, solo sin ventas. */
const BORRADO: Record<string, (d: any) => string> = {
  'evento.borrar': (d) => `Borró la fecha “${d.nombre ?? ''}” para siempre (no tenía ventas)`,
  'entrada.borrar': (d) => `Borró la entrada “${d.nombre ?? ''}”${Number(d.tandas) ? ` con ${d.tandas} ${Number(d.tandas) === 1 ? 'tanda' : 'tandas'}` : ''}`,
  'tanda.borrar': (d) => `Borró la tanda “${d.nombre ?? ''}” de ${d.entrada ?? 'una entrada'}`,
  'barra.producto_borrado': (d) => `Borró “${d.nombre ?? ''}” de la carta`,
  'beneficio.borrar': (d) => `Borró el beneficio “${d.nombre ?? ''}” y sus ${Number(d.links) || 0} links sin usar`,
  'objetivo.borrar': (d) => `Borró el objetivo de ${Number(d.entradas) || 0} entradas`,
};

const BARRA: Record<string, (d: any) => string> = {
  'barra.caja_abierta': (d) => `Abrió la caja de ${d.barra ?? 'la barra'} con ${money(Number(d.fondo) || 0)}`,
  'barra.caja_cerrada': (d) => `Cerró la caja de ${d.barra ?? 'la barra'}: debía haber ${money(Number(d.esperado) || 0)}, contó ${money(Number(d.contado) || 0)} (${Number(d.diferencia) === 0 ? 'justa' : Number(d.diferencia) < 0 ? `faltaron ${money(-Number(d.diferencia))}` : `sobraron ${money(Number(d.diferencia))}`})${d.por_encargado ? ', cerrada por el encargado' : ''}`,
  'barra.retiro': (d) => `Retiró ${money(Number(d.monto) || 0)} de la caja de ${d.barra ?? 'la barra'}`,
  'barra.venta_anulada': (d) => `Deshizo una venta de ${money(Number(d.total) || 0)}: “${d.motivo ?? 'sin motivo'}”`,
  'barra.anulacion_pedida': (d) => `Pidió deshacer una venta de ${money(Number(d.total) || 0)} pasados los 5 minutos: “${d.motivo ?? ''}”`,
  'barra.anulacion_resuelta': (d) => `${d.aprobada ? 'Aprobó' : 'Rechazó'} deshacer una venta de ${money(Number(d.total) || 0)}${d.nota ? ` (${d.nota})` : ''}`,
  'barra.caja_revisada': (d) => `Anotó sobre una caja: ${d.nota ?? 'sin nota'}`,
  'barra.inventario': (d) => `Cargó el inventario (${({ apertura: 'al abrir', reposicion: 'entradas', merma: 'rotas o regaladas', cierre: 'al cerrar' } as Record<string, string>)[d.tipo] ?? d.tipo}): ${d.productos} ${Number(d.productos) === 1 ? 'producto' : 'productos'}${d.nota ? ` (${d.nota})` : ''}`,
  'barra.inventario_producto': (d) => (d.se_cuenta ? `Marcó un producto para contarlo en el inventario (gasta ${d.unidades} por venta)` : 'Dejó de contar un producto en el inventario'),
  'barra.encargado': (d) => (d.encargado ? 'Marcó a alguien como encargado de barra' : 'Quitó a alguien como encargado de barra'),
};

export function describeAudit(a: { entity: string; action: string; detail: string; entityId?: string }, db: Pick<DB, 'ticketTypes' | 'batches' | 'products' | 'profiles'>): string {
  let d: any;
  try { d = JSON.parse(a.detail); } catch { return a.detail; }   // texto ya legible (datos viejos)
  if (!d || typeof d !== 'object') return a.detail;
  const pay = PAYMENT[a.action] ?? BARRA[a.action] ?? MESA[a.action] ?? BORRADO[a.action];
  if (pay) return pay(d);
  if (d.nuevo) return `Creó ${subject(a.entity, d.nuevo, db)}`;
  if (d.borrado) return `Borró ${subject(a.entity, d.borrado, db)}`;
  if (d.cambios) {
    // Para nombrar lo que cambió se usa el estado actual (si sigue existiendo).
    const current: Record<string, any> =
      a.entity === 'ticket_types' ? { name: db.ticketTypes.find((t) => t.id === a.entityId)?.name } :
      a.entity === 'batches' ? (() => { const b = db.batches.find((x) => x.id === a.entityId); return { name: b?.name, ticket_type_id: b?.ticketTypeId }; })() :
      a.entity === 'bar_products' ? { name: db.products.find((p) => p.id === a.entityId)?.name } : {};
    const parts = changeParts(d.cambios);
    if (!parts.length) return `Cambió ${subject(a.entity, current, db)}`;
    const shown = parts.slice(0, MAX_PARTS).join(', ');
    const rest = parts.length - MAX_PARTS;
    return `Cambió ${subject(a.entity, current, db)}: ${shown}${rest > 0 ? ` y ${rest} ${rest === 1 ? 'cambio' : 'cambios'} más` : ''}`;
  }
  return a.detail;
}
