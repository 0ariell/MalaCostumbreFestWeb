import type { Batch, CommissionRule, DB, EventRole, Order, Profile, Promoter, Ticket, TicketType, Wallet } from '@/lib/domain/types';

/**
 * Datos de ejemplo DETERMINÍSTICOS: el mismo seed genera los mismos IDs y secretos de QR
 * en cualquier navegador. Así, un QR de la cuenta demo abierto en un celular
 * se puede escanear con la app de puerta abierta en otro.
 */
export const DEMO_VERSION = 4;
export const EVENT_ID = 'ev-mala-2026-11';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const NOMBRES = ['Martina', 'Valentina', 'Sofía', 'Camila', 'Lucía', 'Julieta', 'Agustina', 'Delfina', 'Catalina', 'Milagros', 'Mateo', 'Santiago', 'Benjamín', 'Thiago', 'Joaquín', 'Lautaro', 'Facundo', 'Tomás', 'Bautista', 'Franco', 'Ignacio', 'Nicolás', 'Bianca', 'Abril', 'Zoe', 'Morena', 'Ramiro', 'Gonzalo', 'Lara', 'Pilar'];
const APELLIDOS = ['González', 'Rodríguez', 'Gómez', 'Fernández', 'López', 'Díaz', 'Martínez', 'Pérez', 'Romero', 'Sosa', 'Álvarez', 'Torres', 'Ruiz', 'Ramírez', 'Flores', 'Acosta', 'Benítez', 'Medina', 'Herrera', 'Suárez', 'Aguirre', 'Giménez', 'Gutiérrez', 'Molina', 'Castro', 'Ortiz', 'Silva', 'Rojas', 'Navarro', 'Vega'];

export const DEMO_USERS = {
  owner: 'u-owner',
  socio: 'u-socio',
  tomi: 'u-tomi',
  flor: 'u-flor',
  juani: 'u-juani',
  puerta: 'u-puerta',
  barra: 'u-barra',
  martina: 'u-martina',
} as const;

export function createSeed(): DB {
  const r = rng(20261120);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('');
  const fullName = () => `${pick(NOMBRES)} ${pick(APELLIDOS)}`;
  const dni = () => `${38 + Math.floor(r() * 8)}.${String(Math.floor(r() * 1000)).padStart(3, '0')}.${String(Math.floor(r() * 1000)).padStart(3, '0')}`;
  const at = (day: number, h: number, m = 0) => new Date(Date.UTC(2026, 8, 22 + day, h + 3, m)).toISOString();

  const profiles: Profile[] = [
    { id: 'u-owner', name: 'Owner (vos)', email: 'owner@malacostumbre.demo', dni: '30.000.001' },
    { id: 'u-socio', name: 'Socio', email: 'socio@malacostumbre.demo', dni: '30.000.002' },
    { id: 'u-tomi', name: 'Tomás Rivero', email: 'tomi@malacostumbre.demo', dni: '37.411.209' },
    { id: 'u-flor', name: 'Florencia Ibarra', email: 'flor@malacostumbre.demo', dni: '38.120.554' },
    { id: 'u-juani', name: 'Juani Cabrera', email: 'juani@malacostumbre.demo', dni: '41.552.310' },
    { id: 'u-cami', name: 'Cami Ledesma', email: 'cami@malacostumbre.demo', dni: '42.110.871' },
    { id: 'u-lauti', name: 'Lauti Paz', email: 'lauti@malacostumbre.demo', dni: '41.987.002' },
    { id: 'u-sofi', name: 'Sofi Arce', email: 'sofi@malacostumbre.demo', dni: '42.770.415' },
    { id: 'u-nacho', name: 'Nacho Vidal', email: 'nacho@malacostumbre.demo', dni: '40.334.198' },
    { id: 'u-meli', name: 'Meli Quiroga', email: 'meli@malacostumbre.demo', dni: '43.002.776' },
    { id: 'u-puerta', name: 'Puerta · Equipo A', email: 'puerta@malacostumbre.demo', dni: '35.000.101' },
    { id: 'u-barra', name: 'Barra principal', email: 'barra@malacostumbre.demo', dni: '35.000.201' },
    { id: 'u-martina', name: 'Martina López', email: 'martina@malacostumbre.demo', dni: '43.218.775', phone: '11 5555-0101', birthDate: '2001-03-14' },
  ];

  const role = (userId: string, role: EventRole['role'], parentId?: string): EventRole => ({ userId, eventId: EVENT_ID, role, parentId, active: true });
  const roles: EventRole[] = [
    role('u-owner', 'owner'), role('u-socio', 'owner'),
    role('u-tomi', 'organizador'), role('u-flor', 'organizador'),
    role('u-juani', 'rrpp', 'u-tomi'), role('u-cami', 'rrpp', 'u-tomi'), role('u-lauti', 'rrpp', 'u-tomi'),
    role('u-sofi', 'rrpp', 'u-flor'), role('u-nacho', 'rrpp', 'u-flor'), role('u-meli', 'rrpp', 'u-flor'),
    role('u-puerta', 'puerta'), role('u-barra', 'barra'), role('u-martina', 'cliente'),
  ];

  const promo = (userId: string, slug: string, guestQuota: number): Promoter => ({ userId, eventId: EVENT_ID, slug, code: slug.toUpperCase(), guestQuota, cashLimit: 150000 });
  const promoters: Promoter[] = [
    promo('u-tomi', 'tomi', 20), promo('u-flor', 'flor', 20),
    promo('u-juani', 'juani', 15), promo('u-cami', 'cami', 12), promo('u-lauti', 'lauti', 10),
    promo('u-sofi', 'sofi', 15), promo('u-nacho', 'nacho', 10), promo('u-meli', 'meli', 12),
  ];

  const tt = (id: string, name: string, kind: TicketType['kind'], description: string, peoplePerUnit: number, barCredit: number, maxPerOrder: number, sortOrder: number): TicketType =>
    ({ id, eventId: EVENT_ID, name, kind, description, peoplePerUnit, barCredit, maxPerOrder, sortOrder });
  const ticketTypes: TicketType[] = [
    tt('tt-general', 'General', 'general', 'Acceso general a la fiesta.', 1, 0, 10, 1),
    tt('tt-barra', 'Entrada + Barra', 'barra', 'Tu entrada con $10.000 para consumir en la barra usando el mismo QR.', 1, 10000, 10, 2),
    tt('tt-vip', 'VIP', 'vip', 'Sector VIP, fila preferencial y $5.000 en barra.', 1, 5000, 6, 3),
    tt('tt-mesa', 'Mesa VIP x6', 'mesa', 'Mesa para 6 con $60.000 de consumición compartida. Cada invitado recibe su QR.', 6, 60000, 1, 4),
  ];

  const b = (id: string, ticketTypeId: string, name: string, sortOrder: number, price: number, quota: number): Batch =>
    ({ id, ticketTypeId, name, sortOrder, price, serviceFee: 0, quota, sold: 0, reserved: 0 });
  const batches: Batch[] = [
    b('b-gen-1', 'tt-general', 'Preventa 1', 1, 8000, 100), b('b-gen-2', 'tt-general', 'Preventa 2', 2, 10000, 100), b('b-gen-3', 'tt-general', 'General', 3, 13000, 50),
    b('b-bar-1', 'tt-barra', 'Preventa 1', 1, 15000, 30), b('b-bar-2', 'tt-barra', 'Preventa 2', 2, 17000, 30), b('b-bar-3', 'tt-barra', 'General', 3, 20000, 15),
    b('b-vip-1', 'tt-vip', 'Preventa 1', 1, 18000, 15), b('b-vip-2', 'tt-vip', 'Preventa 2', 2, 22000, 15), b('b-vip-3', 'tt-vip', 'General', 3, 26000, 10),
    b('b-mesa-1', 'tt-mesa', 'Preventa 1', 1, 150000, 3), b('b-mesa-2', 'tt-mesa', 'Preventa 2', 2, 180000, 3), b('b-mesa-3', 'tt-mesa', 'General', 3, 210000, 0),
  ];

  const db: DB = {
    version: DEMO_VERSION,
    event: { id: EVENT_ID, name: 'Mala Costumbre', date: '2026-11-21T02:00:00.000Z', venue: 'Sucht', address: 'Dirección a confirmar', capacity: 400, doorsOpen: 'A confirmar', minAge: 18, status: 'en_venta' },
    profiles, roles, ticketTypes, batches, promoters,
    orders: [], tickets: [], wallets: [], walletTxns: [], guests: [], checkins: [], cash: [], barSales: [], coupons: [], blacklist: [], audit: [], invitations: [],
    products: [
      ['p-fernet', 'Fernet con coca', 'tragos', 5000], ['p-gin', 'Gin tonic', 'tragos', 6500], ['p-vodka', 'Vodka + energizante', 'tragos', 6500],
      ['p-autor', 'Trago de autor', 'tragos', 7500], ['p-lata', 'Cerveza lata', 'cervezas', 4000], ['p-balde', 'Balde x6 latas', 'cervezas', 21000],
      ['p-shot', 'Shot', 'shots', 2500], ['p-agua', 'Agua', 'sin_alcohol', 2000], ['p-speed', 'Energizante', 'sin_alcohol', 3000],
      ['p-champ', 'Champagne (botella)', 'botellas', 45000], ['p-vodka-bot', 'Vodka (botella)', 'botellas', 60000],
    ].map(([id, name, category, price]) => ({ id: id as string, eventId: EVENT_ID, name: name as string, category: category as never, price: price as number, active: true })),
    rules: [
      { id: 'cr-rrpp', eventId: EVENT_ID, name: 'Públicas · general', beneficiary: 'rrpp', calc: 'porcentaje', tiers: [{ from: 0, value: 8 }, { from: 30, value: 10 }, { from: 60, value: 12 }], appliesTo: 'ambas', requiresCheckIn: false, active: true },
      { id: 'cr-mesa', eventId: EVENT_ID, name: 'Públicas · mesas', beneficiary: 'rrpp', ticketTypeId: 'tt-mesa', calc: 'fijo_por_entrada', tiers: [{ from: 0, value: 15000 }], appliesTo: 'ambas', requiresCheckIn: false, active: true },
      { id: 'cr-org', eventId: EVENT_ID, name: 'Organizadores · override', beneficiary: 'organizador', calc: 'porcentaje', tiers: [{ from: 0, value: 3 }], appliesTo: 'ambas', requiresCheckIn: false, active: true },
    ] satisfies CommissionRule[],
    settings: { mpFeePct: 6, reservationMinutes: 15, transferDeadlineHours: 24, qrRotationSeconds: 30 },
  };

  // ---------- ventas ----------
  let orderSeq = 1000, ticketSeq = 10000;
  const weights: [string | null, number][] = [['u-juani', 3], ['u-cami', 2.4], ['u-lauti', 1.4], ['u-sofi', 2.1], ['u-nacho', 1], ['u-meli', 1.7], ['u-tomi', 0.6], ['u-flor', 0.5], [null, 1.3]];
  const wsum = weights.reduce((a, [, w]) => a + w, 0);
  const pickPromoter = () => { let x = r() * wsum; for (const [p, w] of weights) { x -= w; if (x <= 0) return p; } return null; };

  function sell(batch: Batch, qty: number, opts: { promoterId: string | null; channel: Order['channel']; createdAt: string; buyer: { id: string; name: string; dni: string; email: string } }) {
    const type = ticketTypes.find((t) => t.id === batch.ticketTypeId)!;
    const id = `ord-${++orderSeq}`;
    const subtotal = batch.price * qty;
    const order: Order = {
      id, eventId: EVENT_ID, buyerId: opts.buyer.id, buyerName: opts.buyer.name, buyerDni: opts.buyer.dni, buyerEmail: opts.buyer.email,
      promoterId: opts.promoterId ?? undefined, channel: opts.channel, status: 'pagada',
      items: [{ batchId: batch.id, ticketTypeId: type.id, quantity: qty, unitPrice: batch.price, unitFee: 0 }],
      subtotal, fees: 0, total: subtotal, createdAt: opts.createdAt, paidAt: opts.createdAt,
      createdBy: opts.channel === 'efectivo' ? opts.promoterId! : opts.buyer.id,
      mpPaymentId: opts.channel === 'online' ? `MP-${hex(10)}` : undefined,
    };
    db.orders.push(order);
    batch.sold += qty;
    let shared: Wallet | undefined;
    if (type.kind === 'mesa') {
      shared = { id: `w-${id}`, eventId: EVENT_ID, label: `Mesa de ${opts.buyer.name}`, initial: type.barCredit * qty, balance: type.barCredit * qty };
      db.wallets.push(shared);
    }
    for (let i = 0; i < qty * type.peoplePerUnit; i++) {
      const tid = `tk-${++ticketSeq}`;
      const first = i === 0;
      let walletId = shared?.id;
      const holderName = first ? opts.buyer.name : type.kind === 'mesa' ? `Invitado ${i + 1} · mesa ${opts.buyer.name.split(' ')[0]}` : fullName();
      if (!walletId && type.barCredit > 0) {
        const w: Wallet = { id: `w-${tid}`, eventId: EVENT_ID, label: holderName, initial: type.barCredit, balance: type.barCredit };
        db.wallets.push(w);
        walletId = w.id;
      }
      const t: Ticket = {
        id: tid, orderId: id, eventId: EVENT_ID, ticketTypeId: type.id, batchId: batch.id,
        ownerId: first ? opts.buyer.id : undefined, holderName, holderDni: first ? opts.buyer.dni : dni(),
        holderEmail: first ? opts.buyer.email : undefined, qrSecret: hex(32), status: 'valida', walletId,
        seatRole: type.kind === 'mesa' ? (first ? 'titular' : 'invitado') : undefined, promoterId: opts.promoterId ?? undefined, transfers: 0,
      };
      db.tickets.push(t);
    }
    if (opts.channel === 'efectivo' && opts.promoterId) {
      const parent = roles.find((x) => x.userId === opts.promoterId && x.role === 'rrpp')?.parentId ?? opts.promoterId;
      db.cash.push({ id: `c-${db.cash.length + 1}`, eventId: EVENT_ID, kind: 'venta', amount: subtotal, promoterId: opts.promoterId, organizerId: parent, orderId: id, reconciled: false, at: opts.createdAt, by: opts.promoterId });
    }
    return order;
  }

  const plan: Record<string, number> = { 'b-gen-1': 99, 'b-gen-2': 46, 'b-bar-1': 30, 'b-bar-2': 11, 'b-vip-1': 15, 'b-vip-2': 6, 'b-mesa-1': 3, 'b-mesa-2': 1 };
  for (const batch of batches) {
    let left = plan[batch.id] ?? 0;
    const type = ticketTypes.find((t) => t.id === batch.ticketTypeId)!;
    while (left > 0) {
      const q = type.kind === 'mesa' ? 1 : Math.min(left, 1 + Math.floor(r() * r() * 4));
      left -= q;
      const day = batch.sortOrder === 1 ? Math.floor(r() * 11) : 11 + Math.floor(r() * 11);
      const promoterId = pickPromoter();
      const channel = promoterId && r() < 0.27 ? 'efectivo' : 'online';
      const name = fullName();
      sell(batch, q, { promoterId, channel, createdAt: at(day, 10 + Math.floor(r() * 13), Math.floor(r() * 60)), buyer: { id: `u-b${orderSeq + 1}`, name, dni: dni(), email: `${name.split(' ')[0]!.toLowerCase()}${Math.floor(r() * 90 + 10)}@mail.com` } });
    }
  }
  // La compra de la clienta demo (siempre la misma entrada, para poder escanearla desde otro dispositivo)
  const martina = profiles.find((p) => p.id === 'u-martina')!;
  sell(batches.find((x) => x.id === 'b-gen-1')!, 1, { promoterId: 'u-juani', channel: 'online', createdAt: at(3, 19, 12), buyer: martina });
  sell(batches.find((x) => x.id === 'b-bar-2')!, 1, { promoterId: 'u-juani', channel: 'online', createdAt: at(15, 21, 40), buyer: martina });
  db.tickets.filter((t) => t.ownerId === 'u-martina').forEach((t) => (t.qrSecret = `demo-martina-${t.batchId}`));

  // ---------- rendiciones de efectivo ----------
  for (const p of promoters) {
    const sold = db.cash.filter((c) => c.promoterId === p.userId && c.kind === 'venta').reduce((a, c) => a + c.amount, 0);
    if (!sold) continue;
    const org = roles.find((x) => x.userId === p.userId && x.role === 'rrpp')?.parentId ?? p.userId;
    const r1 = Math.round((sold * 0.45) / 1000) * 1000;
    const r2 = Math.round((sold * (0.15 + r() * 0.2)) / 1000) * 1000;
    if (r1) db.cash.push({ id: `c-${db.cash.length + 1}`, eventId: EVENT_ID, kind: 'rendicion', amount: r1, promoterId: p.userId, organizerId: org, reconciled: true, reconciledBy: 'u-owner', at: at(12, 22), by: org });
    if (r2) db.cash.push({ id: `c-${db.cash.length + 1}`, eventId: EVENT_ID, kind: 'rendicion', amount: r2, promoterId: p.userId, organizerId: org, reconciled: false, at: at(19, 21), by: org });
  }

  // ---------- listas free ----------
  const kinds = [
    { kind: 'free', validUntil: '01:30' }, { kind: 'free', validUntil: '01:30' },
    { kind: 'descuento', validUntil: '02:00', discountPct: 50 }, { kind: 'free_consumicion' },
  ] as const;
  for (const p of promoters) {
    const n = 3 + Math.floor(r() * Math.min(8, p.guestQuota - 3));
    for (let i = 0; i < n; i++) {
      const k = pick([...kinds]);
      db.guests.push({ id: `g-${db.guests.length + 1}`, eventId: EVENT_ID, promoterId: p.userId, name: fullName(), dni: dni(), kind: k.kind, validUntil: 'validUntil' in k ? k.validUntil : undefined, discountPct: 'discountPct' in k ? k.discountPct : undefined, createdAt: at(10 + Math.floor(r() * 11), 18) });
    }
  }

  db.coupons.push({ id: 'cp-1', eventId: EVENT_ID, code: 'MALA10', kind: 'porcentaje', value: 10, maxUses: 50, uses: 7, active: true });
  const blocked = db.tickets[17]!;
  db.blacklist.push({ dni: blocked.holderDni, name: blocked.holderName, reason: 'Incidente en una edición anterior', at: at(17, 14, 30), by: 'u-owner' });

  db.audit = [
    { at: at(-2, 18, 2), actor: 'u-owner', action: 'evento.crear', entity: 'event', detail: 'Creó el evento “Mala Costumbre” (aforo 400)' },
    { at: at(-2, 18, 20), actor: 'u-owner', action: 'tandas.configurar', entity: 'batch', detail: 'Configuró 3 tandas para General, Entrada + Barra, VIP y Mesa VIP x6' },
    { at: at(-1, 12, 5), actor: 'u-owner', action: 'usuarios.invitar', entity: 'role', detail: 'Invitó a Tomás Rivero y Florencia Ibarra como organizadores' },
    { at: at(-1, 12, 40), actor: 'u-owner', action: 'comisiones.definir', entity: 'commission_rule', detail: 'Definió comisiones: públicas 8/10/12% por escalones, mesas $15.000 fijo, organizadores 3%' },
    { at: at(11, 0, 0), actor: 'sistema', action: 'tanda.agotada', entity: 'batch', detail: 'Preventa 1 de General agotada: pasa a Preventa 2' },
    { at: at(12, 22, 10), actor: 'u-owner', action: 'caja.conciliar', entity: 'cash', detail: 'Concilió las rendiciones de efectivo de ambos equipos' },
    { at: at(17, 14, 30), actor: 'u-owner', action: 'blacklist.agregar', entity: 'blacklist', detail: `Agregó el DNI ${blocked.holderDni} a la blacklist` },
  ].reverse().map((a, i) => ({ id: `a-${i + 1}`, at: a.at, actorId: a.actor, actorName: a.actor === 'sistema' ? 'Sistema' : 'Owner (vos)', action: a.action, entity: a.entity, detail: a.detail }));

  return db;
}
