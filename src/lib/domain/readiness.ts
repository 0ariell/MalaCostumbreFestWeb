import type { DB } from './types';
import { featuresOf } from './eventFeatures';

/**
 * "Puesta en marcha": qué falta para abrir la venta, calculado de los datos reales.
 * Lista con progreso (efecto gradiente de meta, Kivetz et al. 2006) y, en cada paso,
 * por qué importa y el camino directo para hacerlo (NN/g, estados vacíos).
 */
export type ReadyState = 'ok' | 'todo' | 'warn' | 'external';
export interface ReadyItem {
  id: string;
  title: string;
  /** Por qué importa, en una línea. */
  why: string;
  state: ReadyState;
  /** Qué falta concretamente (solo si no está listo). */
  detail?: string;
  /** Sección del panel donde se resuelve, o etapa del plan si es externo. */
  href?: string;
  plan?: string;
  required: boolean;
}

interface ReadyFlags { onlinePayments: boolean; ownEmail: boolean; legalReviewed: boolean; contactEmail: boolean }

const pending = (s: string) => !s.trim() || /confirmar/i.test(s);

export function readiness(db: DB, flags: ReadyFlags): { items: ReadyItem[]; done: number; total: number; canPublish: boolean } {
  const currentTypes = db.ticketTypes.filter((t) => !t.archivedAt);
  const roles = db.roles.filter((r) => r.active);
  const sellers = roles.filter((r) => r.role === 'rrpp' || r.role === 'organizador').length;
  const door = roles.filter((r) => r.role === 'puerta').length;
  const invited = (db.invitations ?? []).filter((i) => !i.acceptedAt).length;
  const typesWithoutPrice = currentTypes.filter((t) => !db.batches.some((b) => b.ticketTypeId === t.id && (b.free || b.price > 0) && b.quota > 0));
  const seats = currentTypes.filter((t) => t.sector !== 'extra').reduce((sum, t) => sum + db.batches.filter((b) => b.ticketTypeId === t.id).reduce((a, b) => a + b.quota, 0) * Math.max(1, t.peoplePerUnit), 0);
  const ev = db.event;
  // Barra o puerta del lugar: no se piden en esta fecha.
  const f = featuresOf(db.settings);

  const items: ReadyItem[] = [
    { id: 'owner', title: 'Tu cuenta de dueño', why: 'Sin dueño nadie puede configurar ni ver la plata.', state: 'ok', required: true },
    {
      id: 'evento', title: 'Datos del evento', why: 'Dirección, horario y aforo salen en la web y en cada entrada.', href: '/panel/evento', required: true,
      ...(pending(ev.address) || pending(ev.doorsOpen) || ev.capacity <= 0
        ? { state: 'todo', detail: [pending(ev.address) && 'dirección', pending(ev.doorsOpen) && 'horario', ev.capacity <= 0 && 'aforo'].filter(Boolean).join(', ') + ' sin confirmar' }
        : { state: 'ok' }),
    },
    {
      id: 'entradas', title: 'Entradas, tandas y precios', why: 'Es lo que la gente compra. Cada tipo necesita al menos una tanda con precio y cupo.', href: '/panel/entradas', required: true,
      ...(currentTypes.length === 0
        ? { state: 'todo', detail: 'No hay entradas cargadas' }
        : typesWithoutPrice.length
          ? { state: 'todo', detail: `Sin precio o cupo: ${typesWithoutPrice.map((t) => t.name).join(', ')}` }
          : ev.capacity > 0 && seats > ev.capacity
            ? { state: 'warn', detail: `Los cupos suman ${seats} personas y el aforo es ${ev.capacity}` }
            : { state: 'ok' }),
    },
    {
      id: 'equipo', title: 'Equipo con accesos', why: f.door ? 'Públicas para vender y al menos una persona de puerta para controlar el ingreso.' : 'Públicas para vender. La puerta la maneja el lugar.', href: '/panel/usuarios', required: true,
      ...(door || !f.door ? { state: 'ok', ...(sellers ? {} : { detail: 'Sin públicas: solo vende el dueño' }) } : { state: 'todo', detail: [!sellers && 'sin públicas ni organizadores', !door && 'sin nadie de puerta', invited && `${invited} ${invited === 1 ? 'invitación espera' : 'invitaciones esperan'} que se registren`].filter(Boolean).join(' · ') }),
    },
    ...(!f.bar ? [] : [{
      id: 'barra', title: 'Carta de la barra', why: 'Necesaria si venden entradas con saldo de barra o cobran la barra con el sistema.', href: '/panel/barra',
      required: currentTypes.some((t) => t.barCredit > 0),
      ...(db.products.some((p) => p.active) ? { state: 'ok' as const } : { state: 'todo' as const, detail: 'Sin productos cargados' }),
    }]),
    { id: 'pagos', title: 'Cobro online con Mercado Pago', why: 'Las entradas se pagan por Mercado Pago o transferencia: sin esto no hay cobro con tarjeta.', plan: 'Etapa 3', required: true, state: flags.onlinePayments ? 'ok' : 'external', detail: flags.onlinePayments ? undefined : 'Cuenta de MP del proyecto + credenciales + prueba completa' },
    { id: 'mails', title: 'Mails con dominio propio', why: 'Que el mail de la entrada llegue y no caiga en spam.', plan: 'Etapa 4', required: true, state: flags.ownEmail ? 'ok' : 'external', detail: flags.ownEmail ? undefined : 'Dominio verificado en Resend y envío activado' },
    { id: 'legal', title: 'Legal revisado', why: 'Términos, privacidad y botón de arrepentimiento son obligatorios para vender online.', plan: 'Etapa 5', required: true, state: flags.legalReviewed && flags.contactEmail ? 'ok' : 'external', detail: [!flags.legalReviewed && 'revisión de un abogado', !flags.contactEmail && 'mail de contacto del proyecto'].filter(Boolean).join(' · ') || undefined },
  ];
  const required = items.filter((i) => i.required);
  const canPublish = required.every((i) => i.state === 'ok' || i.state === 'warn');
  items.push({
    id: 'publicar', title: 'Abrir la venta', why: 'El evento pasa de borrador a "en venta" y las entradas aparecen en la web.', href: '/panel', required: true,
    state: ev.status !== 'borrador' ? 'ok' : 'todo', detail: ev.status !== 'borrador' ? undefined : canPublish ? 'Todo listo: ya se puede abrir desde Inicio' : 'Falta completar lo anterior. Se puede abrir igual desde Inicio, pero no se recomienda',
  });
  for (const i of items) if (i.detail) i.detail = i.detail[0]!.toUpperCase() + i.detail.slice(1);
  const counted = items.filter((i) => i.required);
  return { items, done: counted.filter((i) => i.state === 'ok').length, total: counted.length, canPublish };
}
