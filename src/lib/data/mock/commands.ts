import type { Api, ScanOutcome } from '@/lib/data/api';
import { activeBatch, available } from '@/lib/domain/batches';
import { canSellCash, promoterCash } from '@/lib/domain/cash';
import { admitTicket as admitRule, guestValidAt, isBlacklisted, validateScan } from '@/lib/domain/access';
import { can, homeFor, type Permission } from '@/lib/domain/permissions';
import { splitCharge } from '@/lib/domain/wallet';
import { money } from '@/lib/domain/money';
import { fail, ok, type DB, type Order, type Profile, type Result, type Role, type Ticket, type Wallet } from '@/lib/domain/types';
import { EVENT_ID } from './seed';
import { store } from './store';

/**
 * Implementación del contrato `Api` sobre la base local del prototipo.
 * Cada comando replica las validaciones que en producción hace la RPC de Postgres
 * (permisos, cupos, topes, estados). Ver supabase/migrations/0001_init.sql.
 */

const wait = (ms = 220) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const randomSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
const norm = (s: string) => s.trim().toLowerCase();
const cleanDni = (s: string) => s.replace(/\D/g, '');

function rolesOf(db: DB, userId: string | null): Role[] {
  if (!userId) return [];
  return db.roles.filter((r) => r.userId === userId && r.active).map((r) => r.role);
}

function actor(db: DB) {
  const id = store.getSession();
  const p = db.profiles.find((x) => x.id === id);
  return { id: id ?? 'anon', name: p?.name ?? 'Anónimo', roles: rolesOf(db, id) };
}

function audit(db: DB, action: string, entity: string, detail: string, entityId?: string, as?: { id: string; name: string }) {
  const a = as ?? actor(db);
  db.audit.unshift({ id: uid('a'), at: now(), actorId: a.id, actorName: a.name, action, entity, entityId, detail });
}

/** Aplica una mutación sobre una copia. Si falla, no se guarda nada (como una transacción). */
async function tx<T>(fn: (db: DB) => Result<T>, delay?: number): Promise<Result<T>> {
  await wait(delay);
  const draft = structuredClone(store.get());
  const res = fn(draft);
  if (res.ok) store.set(draft);
  return res;
}

function requirePerm(db: DB, perm: Permission): Result<ReturnType<typeof actor>> {
  const a = actor(db);
  return can(a.roles, perm) ? ok(a) : fail('No tenés permiso para hacer esto.');
}

function issueTickets(db: DB, order: Order) {
  for (const item of order.items) {
    const type = db.ticketTypes.find((t) => t.id === item.ticketTypeId)!;
    let shared: Wallet | undefined;
    if (type.kind === 'mesa' && type.barCredit > 0) {
      shared = { id: uid('w'), eventId: EVENT_ID, label: `Mesa de ${order.buyerName}`, initial: type.barCredit * item.quantity, balance: type.barCredit * item.quantity };
      db.wallets.push(shared);
    }
    for (let i = 0; i < item.quantity * type.peoplePerUnit; i++) {
      const id = uid('tk');
      const first = i === 0;
      const holderName = type.kind === 'mesa' && !first ? `Invitado ${i + 1} · mesa ${order.buyerName.split(' ')[0]}` : order.buyerName;
      let walletId = shared?.id;
      if (!walletId && type.barCredit > 0) {
        const w: Wallet = { id: uid('w'), eventId: EVENT_ID, label: holderName, initial: type.barCredit, balance: type.barCredit };
        db.wallets.push(w);
        walletId = w.id;
      }
      const t: Ticket = {
        id, orderId: order.id, eventId: EVENT_ID, ticketTypeId: type.id, batchId: item.batchId,
        ownerId: order.buyerId, holderName, holderDni: type.kind === 'mesa' && !first ? '—' : order.buyerDni,
        holderEmail: order.buyerEmail, qrSecret: randomSecret(), status: 'valida', walletId,
        seatRole: type.kind === 'mesa' ? (first ? 'titular' : 'invitado') : undefined,
        promoterId: order.promoterId, transfers: 0,
      };
      db.tickets.push(t);
    }
  }
}

function findOrCreateBuyer(db: DB, b: { name: string; dni: string; email: string }): Profile {
  let p = db.profiles.find((x) => norm(x.email) === norm(b.email));
  if (!p) {
    p = { id: uid('u'), name: b.name.trim(), email: b.email.trim(), dni: b.dni.trim() };
    db.profiles.push(p);
    db.roles.push({ userId: p.id, eventId: EVENT_ID, role: 'cliente', active: true });
  }
  return p;
}

function scanOutcome(db: DB, result: ScanOutcome['result']): ScanOutcome {
  const t = result.ticket;
  if (!t) return { result };
  const type = db.ticketTypes.find((x) => x.id === t.ticketTypeId);
  return {
    result,
    walletBalance: t.walletId ? db.wallets.find((w) => w.id === t.walletId)?.balance : undefined,
    promoterName: t.promoterId ? db.profiles.find((p) => p.id === t.promoterId)?.name : undefined,
    typeName: type?.name,
    batchName: db.batches.find((b) => b.id === t.batchId)?.name,
  };
}

function markCheckIn(db: DB, ticketId: string, gate: string, offline: boolean) {
  const t = db.tickets.find((x) => x.id === ticketId)!;
  t.status = 'usada';
  t.usedAt = now();
  db.checkins.push({ id: uid('ci'), eventId: EVENT_ID, ticketId, direction: 'in', gate, deviceId: 'demo-device', scannedBy: actor(db).id, at: t.usedAt, offline });
}

export const mockApi: Api = {
  async loginWithEmail(email) {
    await wait();
    const db = store.get();
    const p = db.profiles.find((x) => norm(x.email) === norm(email));
    if (!p) return fail('No encontramos una cuenta con ese mail. Probá registrarte.');
    store.setSession(p.id);
    return ok({ home: homeFor(rolesOf(db, p.id)) });
  },

  async loginAsDemo(userId) {
    await wait(80);
    store.setSession(userId);
    return ok({ home: homeFor(rolesOf(store.get(), userId)) });
  },

  async register(input) {
    const age = (Date.now() - new Date(input.birthDate).getTime()) / (365.25 * 864e5);
    if (!(age >= 18)) return fail('Tenés que ser mayor de 18 para crear una cuenta.');
    if (cleanDni(input.dni).length < 7) return fail('Revisá el DNI.');
    if (input.password.length < 8) return fail('La contraseña tiene que tener al menos 8 caracteres.');
    const res = await tx((db) => {
      if (db.profiles.some((p) => norm(p.email) === norm(input.email))) return fail('Ya existe una cuenta con ese mail. Ingresá.');
      const p: Profile = { id: uid('u'), name: input.name.trim(), email: input.email.trim(), dni: input.dni.trim(), phone: input.phone, birthDate: input.birthDate };
      db.profiles.push(p);
      db.roles.push({ userId: p.id, eventId: EVENT_ID, role: 'cliente', active: true });
      return ok(p.id);
    });
    if (!res.ok) return res;
    store.setSession(res.value);
    return ok({ home: '/mi-cuenta' });
  },

  async logout() {
    store.setSession(null);
  },

  async createOrder(input) {
    return tx((db) => {
      const items = input.items.filter((i) => i.quantity > 0);
      if (!items.length) return fail('Elegí al menos una entrada.');
      if (!input.buyer.name.trim() || cleanDni(input.buyer.dni).length < 7 || !input.buyer.email.includes('@'))
        return fail('Completá nombre, DNI y mail.');
      if (isBlacklisted(db, input.buyer.dni)) return fail('No podemos procesar esta compra. Escribinos para más información.');
      const code = input.promoterCode?.trim().toLowerCase();
      const promoter = code ? db.promoters.find((p) => p.slug === code || p.code.toLowerCase() === code) : undefined;
      const coupon = input.couponCode ? db.coupons.find((c) => c.active && c.code.toLowerCase() === input.couponCode!.trim().toLowerCase() && c.uses < c.maxUses) : undefined;
      if (input.couponCode && !coupon) return fail('El cupón no existe o ya se usó.');
      const lines: Order['items'] = [];
      for (const it of items) {
        const type = db.ticketTypes.find((t) => t.id === it.ticketTypeId);
        const batch = type && activeBatch(db, type.id);
        if (!type || !batch) return fail('Una de las entradas se agotó. Actualizá la página.');
        if (it.quantity > type.maxPerOrder) return fail(`Máximo ${type.maxPerOrder} por compra para ${type.name}.`);
        if (available(batch) < it.quantity) return fail(`Quedan ${available(batch)} de ${type.name} en esta tanda.`);
        batch.reserved += it.quantity;
        lines.push({ batchId: batch.id, ticketTypeId: type.id, quantity: it.quantity, unitPrice: batch.price, unitFee: batch.serviceFee });
      }
      const subtotal = lines.reduce((a, l) => a + l.unitPrice * l.quantity, 0);
      const discount = coupon ? (coupon.kind === 'porcentaje' ? Math.round((subtotal * coupon.value) / 100) : Math.min(coupon.value, subtotal)) : 0;
      const fees = lines.reduce((a, l) => a + l.unitFee * l.quantity, 0);
      const buyer = findOrCreateBuyer(db, input.buyer);
      const order: Order = {
        id: uid('ord'), eventId: EVENT_ID, buyerId: buyer.id, buyerName: input.buyer.name.trim(), buyerDni: input.buyer.dni.trim(), buyerEmail: input.buyer.email.trim(),
        promoterId: promoter?.userId, couponCode: coupon?.code, channel: 'online', status: 'pendiente', items: lines,
        subtotal: subtotal - discount, fees, total: subtotal - discount + fees, createdAt: now(), createdBy: buyer.id,
      };
      db.orders.push(order);
      return ok(order);
    });
  },

  async simulatePayment(orderId, outcome) {
    const res = await tx((db) => {
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) return fail('La orden no existe.');
      if (order.status === 'pagada') return ok(order); // idempotente, como el webhook real
      if (order.status !== 'pendiente') return fail('La orden ya no está pendiente.');
      for (const it of order.items) {
        const b = db.batches.find((x) => x.id === it.batchId)!;
        b.reserved = Math.max(0, b.reserved - it.quantity);
        if (outcome === 'aprobado') b.sold += it.quantity;
      }
      if (outcome === 'rechazado') {
        order.status = 'expirada';
        return ok(order);
      }
      order.status = 'pagada';
      order.paidAt = now();
      order.mpPaymentId = `MP-SIM-${Date.now()}`;
      if (order.couponCode) { const c = db.coupons.find((x) => x.code === order.couponCode); if (c) c.uses++; }
      issueTickets(db, order);
      const promoter = order.promoterId ? db.profiles.find((p) => p.id === order.promoterId)?.name : undefined;
      audit(db, 'orden.pagada', 'order', `Pago aprobado (simulado) de ${order.buyerName}: ${money(order.total)}${promoter ? ` · pública ${promoter}` : ''}`, order.id, { id: 'mercadopago', name: 'Mercado Pago' });
      return ok(order);
    }, 900);
    if (res.ok && res.value.status === 'pagada') store.setSession(res.value.buyerId);
    return res;
  },

  async transferTicket(ticketId, to) {
    return tx((db) => {
      const me = actor(db);
      const t = db.tickets.find((x) => x.id === ticketId);
      if (!t || t.ownerId !== me.id) return fail('Esta entrada no es tuya.');
      if (t.status !== 'valida') return fail('Solo se pueden transferir entradas válidas.');
      if (new Date(db.event.date).getTime() - Date.now() < db.settings.transferDeadlineHours * 36e5) return fail('Ya pasó el límite para transferir.');
      if (!to.email.includes('@') || !to.name.trim() || cleanDni(to.dni).length < 7) return fail('Completá nombre, DNI y mail de la otra persona.');
      if (isBlacklisted(db, to.dni)) return fail('No se puede transferir a esa persona.');
      const recipient = findOrCreateBuyer(db, to);
      t.ownerId = recipient.id;
      t.holderName = to.name.trim();
      t.holderDni = to.dni.trim();
      t.holderEmail = to.email.trim();
      t.qrSecret = randomSecret(); // el QR anterior deja de valer
      t.transfers++;
      audit(db, 'entrada.transferir', 'ticket', `${me.name} transfirió una entrada a ${to.name} (${to.email})`, t.id);
      return ok(undefined);
    });
  },

  async cashSale(input) {
    return tx((db) => {
      const perm = requirePerm(db, 'sales.cash');
      if (!perm.ok) return perm;
      const me = perm.value;
      const type = db.ticketTypes.find((t) => t.id === input.ticketTypeId);
      const batch = type && activeBatch(db, type.id);
      if (!type || !batch) return fail('Esa entrada está agotada.');
      if (input.quantity < 1 || input.quantity > type.maxPerOrder) return fail(`Entre 1 y ${type.maxPerOrder} por venta.`);
      if (available(batch) < input.quantity) return fail(`Quedan ${available(batch)} en esta tanda.`);
      if (!input.name.trim() || cleanDni(input.dni).length < 7 || !input.email.includes('@')) return fail('Completá nombre, DNI y mail del comprador.');
      if (isBlacklisted(db, input.dni)) return fail('Ese DNI está bloqueado.');
      const amount = batch.price * input.quantity;
      if (!canSellCash(db, me.id, amount)) {
        const p = db.promoters.find((x) => x.userId === me.id);
        return fail(`Superarías tu tope de ${money(p?.cashLimit ?? 0)} en efectivo. Rendile a tu organizador primero.`);
      }
      const buyer = findOrCreateBuyer(db, input);
      const order: Order = {
        id: uid('ord'), eventId: EVENT_ID, buyerId: buyer.id, buyerName: input.name.trim(), buyerDni: input.dni.trim(), buyerEmail: input.email.trim(),
        promoterId: me.id, channel: 'efectivo', status: 'pagada',
        items: [{ batchId: batch.id, ticketTypeId: type.id, quantity: input.quantity, unitPrice: batch.price, unitFee: 0 }],
        subtotal: amount, fees: 0, total: amount, createdAt: now(), paidAt: now(), createdBy: me.id,
      };
      db.orders.push(order);
      batch.sold += input.quantity;
      issueTickets(db, order);
      const parent = db.roles.find((r) => r.userId === me.id && r.role === 'rrpp')?.parentId ?? me.id;
      db.cash.push({ id: uid('c'), eventId: EVENT_ID, kind: 'venta', amount, promoterId: me.id, organizerId: parent, orderId: order.id, reconciled: false, at: now(), by: me.id });
      audit(db, 'venta.efectivo', 'order', `${me.name} vendió en efectivo ${input.quantity}× ${type.name} a ${input.name} (${money(amount)})`, order.id);
      return ok(order);
    });
  },

  async addGuest(input) {
    return tx((db) => {
      const perm = requirePerm(db, 'guests.manage_own');
      if (!perm.ok) return perm;
      const me = perm.value;
      const p = db.promoters.find((x) => x.userId === me.id);
      if (!p) return fail('No tenés lista asignada.');
      const mine = db.guests.filter((g) => g.promoterId === me.id).length;
      if (mine >= p.guestQuota) return fail(`Llegaste a tu cupo de ${p.guestQuota} invitados.`);
      if (!input.name.trim() || cleanDni(input.dni).length < 7) return fail('Completá nombre y DNI.');
      if (db.guests.some((g) => cleanDni(g.dni) === cleanDni(input.dni))) return fail('Esa persona ya está en una lista.');
      if (isBlacklisted(db, input.dni)) return fail('Ese DNI está bloqueado.');
      const presets = { free: { validUntil: '01:30' }, descuento: { validUntil: '02:00', discountPct: 50 }, free_consumicion: {} } as const;
      db.guests.push({ id: uid('g'), eventId: EVENT_ID, promoterId: me.id, name: input.name.trim(), dni: input.dni.trim(), kind: input.kind, ...presets[input.kind], createdAt: now() });
      audit(db, 'lista.agregar', 'guest', `${me.name} agregó a ${input.name} a su lista`);
      return ok(undefined);
    });
  },

  async removeGuest(guestId) {
    return tx((db) => {
      const me = actor(db);
      const g = db.guests.find((x) => x.id === guestId);
      if (!g || (g.promoterId !== me.id && !can(me.roles, 'config.edit'))) return fail('No podés borrar este invitado.');
      if (g.checkedInAt) return fail('Ya ingresó, no se puede borrar.');
      db.guests = db.guests.filter((x) => x.id !== guestId);
      audit(db, 'lista.quitar', 'guest', `${me.name} quitó a ${g.name} de la lista`);
      return ok(undefined);
    });
  },

  async receiveCash(promoterId, amount) {
    return tx((db) => {
      const perm = requirePerm(db, 'cash.receive');
      if (!perm.ok) return perm;
      const me = perm.value;
      const role = db.roles.find((r) => r.userId === promoterId && r.role === 'rrpp');
      if (!can(me.roles, 'cash.reconcile') && role?.parentId !== me.id) return fail('Esa pública no es de tu equipo.');
      const owed = promoterCash(db, promoterId).owed;
      if (amount <= 0 || amount > owed) return fail(`El monto tiene que estar entre $1 y ${money(owed)}.`);
      const name = db.profiles.find((p) => p.id === promoterId)?.name ?? '';
      db.cash.push({ id: uid('c'), eventId: EVENT_ID, kind: 'rendicion', amount, promoterId, organizerId: role?.parentId ?? me.id, reconciled: false, at: now(), by: me.id });
      audit(db, 'caja.rendicion', 'cash', `${me.name} recibió ${money(amount)} en efectivo de ${name}`);
      return ok(undefined);
    });
  },

  async invitePromoter(input) {
    return tx((db) => {
      const perm = requirePerm(db, 'team.manage');
      if (!perm.ok) return perm;
      const me = perm.value;
      if (!input.name.trim() || !input.email.includes('@')) return fail('Completá nombre y mail.');
      if (db.profiles.some((p) => norm(p.email) === norm(input.email))) return fail('Ya hay alguien con ese mail.');
      let slug = input.name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 10) || 'publica';
      while (db.promoters.some((p) => p.slug === slug)) slug += Math.floor(Math.random() * 10);
      const p: Profile = { id: uid('u'), name: input.name.trim(), email: input.email.trim(), dni: '' };
      db.profiles.push(p);
      db.roles.push({ userId: p.id, eventId: EVENT_ID, role: 'rrpp', parentId: me.id, active: true });
      db.promoters.push({ userId: p.id, eventId: EVENT_ID, slug, code: slug.toUpperCase(), guestQuota: 10, cashLimit: 100000 });
      audit(db, 'usuarios.invitar', 'role', `${me.name} invitó a ${p.name} como pública (código ${slug.toUpperCase()})`);
      return ok({ slug });
    });
  },

  async reconcileCash(id) {
    return tx((db) => {
      const perm = requirePerm(db, 'cash.reconcile');
      if (!perm.ok) return perm;
      const c = db.cash.find((x) => x.id === id && x.kind === 'rendicion');
      if (!c || c.reconciled) return fail('Esa rendición ya está conciliada.');
      c.reconciled = true;
      c.reconciledBy = perm.value.id;
      const org = db.profiles.find((p) => p.id === c.organizerId)?.name;
      audit(db, 'caja.conciliar', 'cash', `Concilió ${money(c.amount)} entregados por ${org}`);
      return ok(undefined);
    });
  },

  async inviteUser(input) {
    return tx((db) => {
      const perm = requirePerm(db, 'users.manage');
      if (!perm.ok) return perm;
      if (!input.name.trim() || !input.email.includes('@')) return fail('Completá nombre y mail.');
      let p = db.profiles.find((x) => norm(x.email) === norm(input.email));
      if (!p) { p = { id: uid('u'), name: input.name.trim(), email: input.email.trim(), dni: '' }; db.profiles.push(p); }
      if (db.roles.some((r) => r.userId === p!.id && r.role === input.role)) return fail('Esa persona ya tiene ese rol.');
      db.roles.push({ userId: p.id, eventId: EVENT_ID, role: input.role, parentId: input.parentId, active: true });
      if (input.role === 'rrpp' || input.role === 'organizador') {
        let slug = p.name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 10) || 'publica';
        while (db.promoters.some((x) => x.slug === slug)) slug += Math.floor(Math.random() * 10);
        if (!db.promoters.some((x) => x.userId === p!.id)) db.promoters.push({ userId: p.id, eventId: EVENT_ID, slug, code: slug.toUpperCase(), guestQuota: 10, cashLimit: 100000 });
      }
      audit(db, 'usuarios.invitar', 'role', `Invitó a ${p.name} (${input.email}) con rol ${input.role}`);
      return ok({ applied: true });
    });
  },

  async setUserActive(userId, active) {
    return tx((db) => {
      const perm = requirePerm(db, 'users.manage');
      if (!perm.ok) return perm;
      if (userId === perm.value.id) return fail('No podés desactivarte a vos mismo.');
      db.roles.filter((r) => r.userId === userId && r.role !== 'cliente').forEach((r) => (r.active = active));
      const name = db.profiles.find((p) => p.id === userId)?.name;
      audit(db, active ? 'usuarios.activar' : 'usuarios.desactivar', 'role', `${active ? 'Reactivó' : 'Desactivó'} el acceso de ${name}`);
      return ok(undefined);
    });
  },

  async cancelInvitation(id) {
    return tx((db) => {
      const perm = requirePerm(db, 'users.manage');
      if (!perm.ok) return perm;
      db.invitations = (db.invitations ?? []).filter((i) => i.id !== id);
      return ok(undefined);
    });
  },

  async setRoleParent(userId, parentId) {
    return tx((db) => {
      const perm = requirePerm(db, 'users.manage');
      if (!perm.ok) return perm;
      db.roles.filter((r) => r.userId === userId && r.role === 'rrpp').forEach((r) => (r.parentId = parentId ?? undefined));
      return ok(undefined);
    });
  },

  async updatePromoter(userId, patch) {
    return tx((db) => {
      const perm = requirePerm(db, 'users.manage');
      if (!perm.ok) return perm;
      const pr = db.promoters.find((x) => x.userId === userId);
      if (!pr) return fail('No existe.');
      Object.assign(pr, patch);
      return ok(undefined);
    });
  },

  async deleteTicketType(id) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      if (db.tickets.some((t) => t.ticketTypeId === id)) return fail('No se puede borrar: ya hay entradas vendidas de este tipo.');
      db.ticketTypes = db.ticketTypes.filter((t) => t.id !== id);
      db.batches = db.batches.filter((b) => b.ticketTypeId !== id);
      return ok(undefined);
    });
  },

  async deleteBatch(id) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      if (db.tickets.some((t) => t.batchId === id)) return fail('No se puede borrar: ya hay entradas vendidas de esta tanda.');
      db.batches = db.batches.filter((b) => b.id !== id);
      return ok(undefined);
    });
  },

  async deleteProduct(id) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      db.products = db.products.filter((p) => p.id !== id);
      return ok(undefined);
    });
  },

  async deleteRule(id) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      db.rules = db.rules.filter((r) => r.id !== id);
      return ok(undefined);
    });
  },

  async startCheckout(input) {
    const res = await mockApi.createOrder(input);
    if (!res.ok) return res;
    return ok({ orderId: res.value.id, initPoint: `/checkout?orden=${res.value.id}&estado=aprobado` });
  },

  async orderStatus(orderId) {
    const o = store.get().orders.find((x) => x.id === orderId);
    return o ? ok({ status: o.status, total: o.total, buyerEmail: o.buyerEmail }) : fail('No existe.');
  },

  async ticketSecrets() {
    return ok(Object.fromEntries(store.get().tickets.map((t) => [t.id, t.qrSecret])));
  },

  async backupExport() {
    return ok(store.get());
  },

  async updateEvent(patch) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      Object.assign(db.event, patch);
      audit(db, 'evento.editar', 'event', 'Actualizó los datos del evento');
      return ok(undefined);
    });
  },

  async updateTicketType(id, patch) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      const t = db.ticketTypes.find((x) => x.id === id);
      if (!t) return fail('No existe.');
      Object.assign(t, patch);
      audit(db, 'entradas.editar', 'ticket_type', `Editó el tipo de entrada ${t.name}`);
      return ok(undefined);
    });
  },

  async updateBatch(id, patch) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      const b = db.batches.find((x) => x.id === id);
      if (!b) return fail('No existe.');
      if (patch.quota !== undefined && patch.quota < b.sold + b.reserved) return fail(`El cupo no puede ser menor a lo vendido (${b.sold + b.reserved}).`);
      if (patch.price !== undefined && patch.price <= 0) return fail('El precio tiene que ser mayor a 0.');
      const type = db.ticketTypes.find((t) => t.id === b.ticketTypeId)?.name;
      const changes = [patch.price !== undefined && patch.price !== b.price ? `precio ${money(b.price)} → ${money(patch.price)}` : '', patch.quota !== undefined && patch.quota !== b.quota ? `cupo ${b.quota} → ${patch.quota}` : ''].filter(Boolean).join(', ');
      Object.assign(b, patch);
      if (changes) audit(db, 'tandas.editar', 'batch', `${type} · ${b.name}: ${changes}`, b.id);
      return ok(undefined);
    });
  },

  async saveRule(rule) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      if (!rule.tiers.length || rule.tiers.some((t) => t.value < 0 || t.from < 0)) return fail('Revisá los escalones.');
      const i = db.rules.findIndex((r) => r.id === rule.id);
      if (i >= 0) db.rules[i] = rule; else db.rules.push(rule);
      audit(db, 'comisiones.editar', 'commission_rule', `Guardó la regla “${rule.name}”: ${rule.tiers.map((t) => `${t.value}${rule.calc === 'porcentaje' ? '%' : '$'} desde ${t.from}`).join(' · ')}`);
      return ok(undefined);
    });
  },

  async updateSettings(patch) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      Object.assign(db.settings, patch);
      audit(db, 'ajustes.editar', 'settings', 'Actualizó los ajustes generales');
      return ok(undefined);
    });
  },

  async createTicketType(input, first) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      const id = uid('tt');
      db.ticketTypes.push({ ...input, id, eventId: EVENT_ID, sortOrder: db.ticketTypes.length + 1 });
      db.batches.push({ ...first, id: uid('b'), ticketTypeId: id, sortOrder: 1, sold: 0, reserved: 0 });
      audit(db, 'entradas.crear', 'ticket_type', `Creó la entrada ${input.name}`);
      return ok(undefined);
    });
  },

  async createBatch(ticketTypeId, input) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      const order = db.batches.filter((b) => b.ticketTypeId === ticketTypeId).length + 1;
      db.batches.push({ ...input, id: uid('b'), ticketTypeId, sortOrder: order, sold: 0, reserved: 0 });
      audit(db, 'tandas.crear', 'batch', `Creó la tanda ${input.name}`);
      return ok(undefined);
    });
  },

  async createProduct(input) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      db.products.push({ id: uid('p'), eventId: EVENT_ID, name: input.name, category: input.category as never, price: input.price, active: true });
      audit(db, 'barra.carta', 'product', `Agregó ${input.name} a la carta`);
      return ok(undefined);
    });
  },

  async updateProduct(id, patch) {
    return tx((db) => {
      const perm = requirePerm(db, 'config.edit');
      if (!perm.ok) return perm;
      const p = db.products.find((x) => x.id === id);
      if (!p) return fail('No existe.');
      Object.assign(p, patch);
      audit(db, 'barra.carta', 'product', `Editó ${p.name} en la carta`);
      return ok(undefined);
    });
  },

  async blockDni(input) {
    return tx((db) => {
      const perm = requirePerm(db, 'blacklist.manage');
      if (!perm.ok) return perm;
      if (cleanDni(input.dni).length < 7) return fail('Revisá el DNI.');
      if (isBlacklisted(db, input.dni)) return fail('Ese DNI ya está bloqueado.');
      db.blacklist.unshift({ ...input, at: now(), by: perm.value.id });
      audit(db, 'blacklist.agregar', 'blacklist', `Bloqueó a ${input.name} (DNI ${input.dni}): ${input.reason}`);
      return ok(undefined);
    });
  },

  async unblockDni(dni) {
    return tx((db) => {
      const perm = requirePerm(db, 'blacklist.manage');
      if (!perm.ok) return perm;
      db.blacklist = db.blacklist.filter((b) => b.dni !== dni);
      audit(db, 'blacklist.quitar', 'blacklist', `Desbloqueó el DNI ${dni}`);
      return ok(undefined);
    });
  },

  async refundsPending() {
    return ok([]);
  },

  async refundOrder(orderId) {
    return tx((db) => {
      const perm = requirePerm(db, 'buyers.manage');
      if (!perm.ok) return perm;
      const o = db.orders.find((x) => x.id === orderId);
      if (!o || o.status !== 'pagada') return fail('Solo se pueden reembolsar órdenes pagadas.');
      const tks = db.tickets.filter((t) => t.orderId === o.id);
      if (tks.some((t) => t.status === 'usada')) return fail('Una de las entradas ya ingresó: no se puede reembolsar.');
      o.status = o.channel === 'online' ? 'reembolsada' : 'anulada';
      tks.forEach((t) => {
        t.status = 'anulada';
        const w = t.walletId && db.wallets.find((x) => x.id === t.walletId);
        if (w) w.balance = 0;
      });
      o.items.forEach((it) => { const b = db.batches.find((x) => x.id === it.batchId)!; b.sold -= it.quantity; });
      if (o.channel === 'efectivo') db.cash.push({ id: uid('c'), eventId: EVENT_ID, kind: 'ajuste', amount: -o.total, promoterId: o.promoterId, reconciled: false, at: now(), by: perm.value.id, note: `Anulación ${o.id}` });
      audit(db, o.channel === 'online' ? 'orden.reembolsar' : 'orden.anular', 'order', `${o.channel === 'online' ? 'Reembolsó por Mercado Pago' : 'Anuló'} la compra de ${o.buyerName} (${money(o.total)})`, o.id);
      return ok(undefined);
    });
  },

  async resendTicket(ticketId) {
    return tx((db) => {
      const t = db.tickets.find((x) => x.id === ticketId);
      if (!t) return fail('No existe.');
      audit(db, 'entrada.reenviar', 'ticket', `Reenvió la entrada de ${t.holderName} a ${t.holderEmail ?? 'su mail'}`, t.id);
      return ok(undefined);
    });
  },

  async scan(raw, opts) {
    const db = structuredClone(store.get());
    const perm = requirePerm(db, 'door.scan');
    if (!perm.ok) return { result: { ok: false, reason: 'formato', message: perm.error } };
    const result = await validateScan(db, raw);
    if (result.ok) {
      markCheckIn(db, result.ticket.id, opts.gate, opts.offline);
      audit(db, 'puerta.ingreso', 'checkin', `Ingreso de ${result.ticket.holderName} por ${opts.gate}${opts.offline ? ' (sin señal)' : ''}`);
      store.set(db);
    }
    const fresh = result.ticket ? { ...result, ticket: db.tickets.find((t) => t.id === result.ticket!.id)! } : result;
    return scanOutcome(db, fresh as ScanOutcome['result']);
  },

  async admitTicket(ticketId, opts) {
    const db = structuredClone(store.get());
    const perm = requirePerm(db, 'door.scan');
    if (!perm.ok) return { result: { ok: false, reason: 'formato', message: perm.error } };
    const t = db.tickets.find((x) => x.id === ticketId);
    if (!t) return { result: { ok: false, reason: 'no_existe', message: 'La entrada no existe.' } };
    const result = admitRule(db, t, 'Ingreso manual por DNI');
    if (result.ok) {
      markCheckIn(db, t.id, opts.gate, opts.offline);
      audit(db, 'puerta.ingreso_manual', 'checkin', `Ingreso manual de ${t.holderName} por ${opts.gate}`);
      store.set(db);
    }
    return scanOutcome(db, result.ok ? { ...result, ticket: db.tickets.find((x) => x.id === t.id)! } : result);
  },

  async admitGuest(guestId, opts) {
    return tx((db) => {
      const perm = requirePerm(db, 'door.scan');
      if (!perm.ok) return perm;
      const g = db.guests.find((x) => x.id === guestId);
      if (!g) return fail('No está en ninguna lista.');
      if (g.checkedInAt) return fail(`${g.name} ya ingresó.`);
      if (isBlacklisted(db, g.dni)) return fail(`DNI ${g.dni} en blacklist.`);
      if (!guestValidAt(g, opts.hhmm)) return fail(`${g.name}: su lista valía hasta las ${g.validUntil}. Puede entrar pagando en puerta.`);
      g.checkedInAt = now();
      db.checkins.push({ id: uid('ci'), eventId: EVENT_ID, guestId: g.id, direction: 'in', gate: opts.gate, deviceId: 'demo-device', scannedBy: perm.value.id, at: g.checkedInAt, offline: opts.offline });
      const promoter = db.profiles.find((p) => p.id === g.promoterId)?.name ?? '';
      audit(db, 'puerta.ingreso_lista', 'checkin', `Ingreso de ${g.name} (lista de ${promoter})`);
      const label = g.kind === 'free' ? 'Free' : g.kind === 'descuento' ? `${g.discountPct}% de descuento` : 'Free con consumición';
      return ok({ name: g.name, detail: `${label} · lista de ${promoter}` });
    }, 120);
  },

  async syncOffline() {
    let n = 0;
    await tx((db) => {
      db.checkins.forEach((c) => { if (c.offline) { c.offline = false; n++; } });
      return ok(undefined);
    }, 400);
    return n;
  },

  async barCharge(input) {
    return tx((db) => {
      const perm = requirePerm(db, 'bar.charge');
      if (!perm.ok) return perm;
      const items = input.items.filter((i) => i.quantity > 0).map((i) => {
        const p = db.products.find((x) => x.id === i.productId && x.active);
        return p ? { productId: p.id, quantity: i.quantity, unitPrice: p.price } : null;
      });
      if (!items.length || items.some((i) => !i)) return fail('El pedido tiene productos inválidos.');
      const total = items.reduce((a, i) => a + i!.unitPrice * i!.quantity, 0);
      const wallet = input.walletId ? db.wallets.find((w) => w.id === input.walletId) : undefined;
      if (input.walletId && !wallet) return fail('Billetera inválida.');
      const split = splitCharge(total, wallet?.balance ?? null);
      const sale = { id: uid('bs'), eventId: EVENT_ID, station: input.station, items: items as NonNullable<(typeof items)[number]>[], total, fromWallet: split.fromWallet, walletId: wallet?.id, paidExtra: split.extra, extraMethod: split.extra > 0 ? input.extraMethod : undefined, at: now(), by: perm.value.id };
      if (wallet && split.fromWallet > 0) {
        wallet.balance = split.balanceAfter;
        db.walletTxns.push({ id: uid('wt'), walletId: wallet.id, amount: -split.fromWallet, reason: 'consumo', barSaleId: sale.id, at: now(), by: perm.value.id });
      }
      db.barSales.push(sale);
      return ok(sale);
    }, 150);
  },

  async resetDemo() {
    await wait(150);
    store.reset();
  },
};
