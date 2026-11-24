/**
 * Escrituras del catálogo desde el panel (etapa 2.2 del plan maestro).
 * Van directo a la API REST de Supabase con la sesión del usuario: la base decide
 * con RLS (solo el owner del evento puede escribir) y cada cambio queda en la
 * auditoría por triggers (migración 20261013135713_owner_configura_desde_panel).
 */
import { supabaseUrl, supabaseKey, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { remoteStore } from './store';
import { accounts } from './accounts';
import { fail, ok, type Batch, type EventInfo, type Result, type Role, type Settings, type TicketType } from '@/lib/domain/types';

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Pasa a snake_case solo las columnas permitidas (nunca id, sold, reserved, event_id ajeno, etc.). */
export function toRow(patch: Record<string, unknown>, allowed: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(patch).filter(([k, v]) => allowed.includes(k) && v !== undefined).map(([k, v]) => [snake(k), v]));
}

/** Errores de Postgres/PostgREST explicados para alguien que no es técnico. */
const DUPLICATE: Record<string, string> = {
  ticket_types: 'Ya hay una entrada con ese nombre. Puede que la haya creado el otro dueño recién: mirá la lista.',
  batches: 'Esa entrada ya tiene una tanda con ese nombre.',
  bar_products: 'Ya hay un producto con ese nombre en la carta.',
  blacklist: 'Ese DNI ya está bloqueado.',
  event_invitations: 'Ese mail ya tiene ese rol invitado.',
};

export function humanDbError(status: number, body: { code?: string; message?: string; details?: string }, table = ''): string {
  const code = body.code || '';
  const msg = `${body.message || ''} ${body.details || ''}`;
  if (status === 401 || code === 'PGRST301') return 'Tu sesión venció. Volvé a ingresar.';
  if (status === 403 || code === '42501') return 'No tenés permiso para hacer este cambio. Solo el dueño puede configurar la fiesta.';
  if (code === '23514' && /dueño/.test(msg)) return 'Tiene que quedar al menos un dueño con acceso.';
  if (code === '23514') {
    if (/sold|reserved|quota/.test(msg)) return 'El cupo no puede ser menor a lo que ya se vendió o está reservado.';
    if (/price/.test(msg)) return 'El precio tiene que ser mayor a 0.';
    if (/capacity/.test(msg)) return 'El aforo tiene que ser mayor a 0.';
    return 'Algún número no es válido (no puede ser negativo ni cero). Revisalo.';
  }
  if (code === '23505') return DUPLICATE[table] ?? 'Ya existe uno igual.';
  if (code === '23503') return table === 'ticket_types' || table === 'batches'
    ? 'No se puede borrar: ya hay entradas vendidas o reservadas. Si no querés venderla más, poné el cupo igual a lo vendido.'
    : 'No se puede borrar: hay ventas o datos que dependen de esto.';
  if (code === '22P02' || code === '23502') return 'Falta completar un dato o tiene un formato inválido.';
  if (code === '22023' && body.message) return body.message;
  if (status === 0) return 'No hay conexión. Revisá tu internet y probá de nuevo.';
  return 'No se pudo guardar. Probá de nuevo en un momento.';
}

async function rest(method: 'POST' | 'PATCH' | 'DELETE', table: string, query: Record<string, string>, body?: unknown): Promise<Result<unknown[]>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/rest/v1/${table}?${new URLSearchParams(query)}`, {
      method,
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return fail(humanDbError(0, {}));
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return fail(humanDbError(response.status, data, table));
  const rows = Array.isArray(data) ? data : [];
  // Con RLS, un cambio sin permiso no da error: simplemente no toca ninguna fila.
  if (rows.length === 0) return fail('No se guardó: no tenés permiso o el dato ya no existe. Recargá la página.');
  return ok(rows);
}

/** Filtro "uno de estos" de PostgREST. Solo ids y DNI (sin comas ni paréntesis). */
const inList = (ids: string[]) => `in.(${ids.filter((x) => /^[0-9a-zA-Z-]+$/.test(x)).join(',')})`;

async function done(r: Result<unknown[]>): Promise<Result> {
  if (!r.ok) return r;
  // Solo lo que cambió (no toda la base): ahorra tráfico de Supabase.
  await remoteStore.sync();
  return ok(undefined);
}

async function rpc(fn: string, body: Record<string, unknown>, table = ''): Promise<Result> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return fail(humanDbError(response.status, data, table));
    await remoteStore.sync();
    return ok(undefined);
  } catch {
    return fail(humanDbError(0, {}));
  }
}

const positive = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const nonNegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** Todas las claves de ajustes del evento (plan 14 suma sectores, transferencia y apertura programada). */
const SETTINGS_KEYS = ['mpFeePct', 'reservationMinutes', 'transferDeadlineHours', 'qrRotationSeconds', 'depositDueTime', 'sectorCapacity', 'transferAlias', 'transferHolder', 'transferBank', 'transferCbu', 'transferReservationMinutes', 'saleOpensAt', 'goalMode', 'goalBasis', 'archivedTypes', 'siteGateEnabled', 'siteGateUntil', 'cover', 'barEnabled', 'doorEnabled', 'showRemaining', 'webHidden'] as const;
const EVENT_COLS = ['name', 'venue', 'address', 'capacity', 'doorsOpen', 'minAge', 'status'] as const;
// El orden (sort_order) no se manda: lo asigna la base con un bloqueo, para que dos dueños
// creando a la vez no generen tandas con el mismo orden.
export const TYPE_COLS = ['name', 'kind', 'description', 'peoplePerUnit', 'barCredit', 'maxPerOrder', 'sector', 'vip', 'active', 'sellable', 'groupPass', 'detail', 'cardIcon', 'sortOrder', 'commissionPct', 'archivedAt', 'allowDeposit'] as const;
const BATCH_COLS = ['name', 'description', 'price', 'serviceFee', 'quota', 'free', 'barCredit', 'entryUntil', 'maxPerDni'] as const;

type NewTicketType = Pick<TicketType, 'name' | 'kind' | 'description' | 'peoplePerUnit' | 'barCredit' | 'maxPerOrder'>;
type NewBatch = Pick<Batch, 'name' | 'price' | 'quota' | 'serviceFee'> & Partial<Pick<Batch, 'description' | 'free' | 'maxPerDni'>>;

export const catalog = {
  async updateEvent(patch: Partial<EventInfo>): Promise<Result> {
    if (patch.capacity !== undefined && !positive(patch.capacity)) return fail('El aforo tiene que ser mayor a 0.');
    if (patch.name !== undefined && !patch.name.trim()) return fail('El evento necesita un nombre.');
    const row = toRow(patch, EVENT_COLS);
    if (patch.date !== undefined) {
      if (Number.isNaN(new Date(patch.date).getTime())) return fail('El día y la hora no son válidos.');
      row.starts_at = new Date(patch.date).toISOString();
    }
    return done(await rest('PATCH', 'events', { id: `eq.${activeEventId}` }, row));
  },

  async updateSettings(patch: Partial<Settings>): Promise<Result> {
    const current = remoteStore.get().settings;
    // Se manda el objeto completo: hay que incluir todas las claves conocidas para no borrar ninguna.
    const settings = toRow({ ...current, ...patch }, SETTINGS_KEYS);
    if (Object.values(settings).some((v) => typeof v === 'number' && !nonNegative(v))) return fail('Los ajustes no pueden ser negativos.');
    const cap = (settings.sector_capacity ?? {}) as Record<string, unknown>;
    if (Object.values(cap).some((v) => !nonNegative(v))) return fail('Los topes por sector no pueden ser negativos.');
    if (settings.deposit_due_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(settings.deposit_due_time))) return fail('La hora límite de las señas no es válida.');
    if (settings.site_gate_until !== null && settings.site_gate_until !== undefined) {
      const gateUntil = new Date(String(settings.site_gate_until));
      if (Number.isNaN(gateUntil.getTime())) return fail('La fecha de reapertura no es válida.');
      if (settings.site_gate_enabled && gateUntil.getTime() <= Date.now()) return fail('La fecha de reapertura tiene que ser futura.');
    }
    if (settings.site_gate_enabled && !settings.site_gate_until) return fail('Elegí cuándo vuelve a estar disponible la web.');
    return done(await rest('PATCH', 'events', { id: `eq.${activeEventId}` }, { settings }));
  },

  async createTicketType(input: NewTicketType, first: NewBatch): Promise<Result> {
    if (!input.name.trim()) return fail('Ponele un nombre a la entrada.');
    if (!first.free && !positive(first.price)) return fail('Ponele un precio mayor a 0, o marcala gratis.');
    if (!positive(first.quota)) return fail('El cupo tiene que ser mayor a 0.');
    // Gratis: la base pide un precio, pero no se cobra (unitPrice da 0).
    if (first.free) first = { ...first, price: first.price || 1 };
    return rpc('create_ticket_type_with_batch', {
      p_event: activeEventId,
      p_name: input.name.trim(),
      p_kind: input.kind,
      p_description: input.description,
      p_people_per_unit: input.peoplePerUnit,
      p_bar_credit: input.barCredit,
      p_max_per_order: input.maxPerOrder,
      p_batch_name: first.name.trim(),
      p_price: first.price,
      p_quota: first.quota,
      p_service_fee: first.serviceFee,
      p_free: !!first.free,
      p_max_per_dni: first.maxPerDni ?? null,
      p_batch_description: first.description ?? '',
    }, 'ticket_types');
  },

  async updateTicketType(id: string, patch: Partial<TicketType>): Promise<Result> {
    if (patch.maxPerOrder !== undefined && !positive(patch.maxPerOrder)) return fail('El máximo por persona tiene que ser al menos 1.');
    if (patch.barCredit !== undefined && !nonNegative(patch.barCredit)) return fail('El saldo de barra no puede ser negativo.');
    return done(await rest('PATCH', 'ticket_types', { id: `eq.${id}` }, toRow(patch, TYPE_COLS)));
  },

  async archiveTicketType(id: string): Promise<Result> {
    return done(await rest('PATCH', 'ticket_types', { id: `eq.${id}` }, { active: false, sellable: false, archived_at: new Date().toISOString() }));
  },

  /** Orden de las entradas (en la web y en el panel): la lista completa, en el orden nuevo. Las tandas no cambian. */
  async reorderTicketTypes(ids: string[]): Promise<Result> {
    return rpc('reorder_ticket_types', { p_event: activeEventId, p_ids: ids }, 'ticket_types');
  },

  /** Mesa vendida por fuera de la web (o vuelta a la venta). La nota queda en la auditoría. */
  async setSoldOutside(id: string, on: boolean, note?: string): Promise<Result> {
    return rpc('set_sold_outside', { p_type: id, p_on: on, p_note: note?.trim() || null }, 'ticket_types');
  },

  async restoreTicketType(id: string): Promise<Result> {
    return done(await rest('PATCH', 'ticket_types', { id: `eq.${id}` }, { archived_at: null }));
  },

  async createBatch(ticketTypeId: string, input: NewBatch): Promise<Result> {
    if (!input.free && !positive(input.price)) return fail('El precio tiene que ser mayor a 0, o marcala gratis.');
    if (!positive(input.quota)) return fail('El cupo tiene que ser mayor a 0.');
    if (input.free) input = { ...input, price: input.price || 1 };
    return done(await rest('POST', 'batches', { select: 'id' }, { ticket_type_id: ticketTypeId, ...toRow({ ...input, name: input.name.trim() }, BATCH_COLS) }));
  },

  async updateBatch(id: string, patch: Partial<Batch>): Promise<Result> {
    const b = remoteStore.get().batches.find((x) => x.id === id);
    if (b && patch.quota !== undefined && patch.quota < b.sold + b.reserved) return fail(`El cupo no puede ser menor a lo vendido o reservado (${b.sold + b.reserved}).`);
    if (patch.price !== undefined && !positive(patch.price)) return fail('El precio tiene que ser mayor a 0.');
    if (patch.name !== undefined && !patch.name.trim()) return fail('Ponele un nombre a la tanda.');
    return done(await rest('PATCH', 'batches', { id: `eq.${id}` }, toRow(patch, BATCH_COLS)));
  },

  async createProduct(input: { name: string; category: string; price: number }): Promise<Result> {
    if (!input.name.trim()) return fail('Ponele un nombre al producto.');
    if (!nonNegative(input.price)) return fail('El precio no puede ser negativo.');
    return done(await rest('POST', 'bar_products', { select: 'id' }, { event_id: activeEventId, name: input.name.trim(), category: input.category, price: input.price, active: true }));
  },

  async updateProduct(id: string, patch: { price?: number; active?: boolean }): Promise<Result> {
    if (patch.price !== undefined && !nonNegative(patch.price)) return fail('El precio no puede ser negativo.');
    return done(await rest('PATCH', 'bar_products', { id: `eq.${id}` }, toRow(patch, ['price', 'active'])));
  },

  async blockDni(input: { dni: string; name: string; reason: string }): Promise<Result> {
    const dni = input.dni.replace(/\D/g, '');
    if (dni.length < 7) return fail('Revisá el DNI: tiene 7 u 8 números.');
    if (!input.name.trim() || !input.reason.trim()) return fail('Completá el nombre y el motivo.');
    return done(await rest('POST', 'blacklist', { select: 'dni' }, { event_id: activeEventId, dni, name: input.name.trim(), reason: input.reason.trim() }));
  },

  async unblockDni(dni: string): Promise<Result> {
    return done(await rest('DELETE', 'blacklist', { event_id: `eq.${activeEventId}`, dni: `eq.${dni}`, select: 'dni' }));
  },

  // --- Equipo ---------------------------------------------------------------
  async inviteUser(input: { name: string; email: string; role: Role; parentId?: string }): Promise<Result<{ applied: boolean }>> {
    const email = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('Revisá el mail.');
    if (input.role === 'cliente') return fail('Elegí un rol del equipo.');
    const res = await rest('POST', 'event_invitations', { select: 'id,accepted_at' },
      { event_id: activeEventId, email, name: input.name.trim(), role: input.role, parent_id: input.role === 'rrpp' ? input.parentId || null : null });
    if (!res.ok && res.error === DUPLICATE.event_invitations) {
      const token = await auth.accessToken();
      if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
      try {
        const response = await fetch(`${supabaseUrl}/rest/v1/rpc/owner_reinvite_team_member`, {
          method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_event: activeEventId, p_email: email, p_role: input.role, p_name: input.name.trim(), p_parent: input.role === 'rrpp' ? input.parentId || null : null }),
          signal: AbortSignal.timeout(15000),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) return fail(humanDbError(response.status, data));
        await remoteStore.sync();
        return ok({ applied: !!data.applied });
      } catch { return fail(humanDbError(0, {})); }
    }
    if (!res.ok) return res;
    // El trigger la aplica al instante si la persona ya tenía cuenta: se vuelve a leer para saberlo.
    const created = res.value[0] as { id: string; accepted_at?: string | null };
    const id = created.id;
    await remoteStore.sync();
    const inv = remoteStore.get().invitations.find((i) => i.id === id);
    return ok({ applied: !!created.accepted_at || !!inv?.acceptedAt });
  },

  /** "Cancelar invitación": por la función auditada (ya no hay DELETE directo sobre la tabla). */
  cancelInvitation: (id: string): Promise<Result> => accounts.cancelInvitation(id),

  async resendInvitation(invitationId: string): Promise<Result<{ email: string; role?: string }>> {
    const token = await auth.accessToken();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/owner_resend_team_invitation`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_invitation: invitationId }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return fail(humanDbError(response.status, data));
      await remoteStore.sync();
      return ok({ email: data?.email || '', role: data?.role });
    } catch {
      return fail(humanDbError(0, {}));
    }
  },

  async setUserActive(userId: string, active: boolean): Promise<Result> {
    return done(await rest('PATCH', 'event_roles', { user_id: `eq.${userId}`, event_id: `eq.${activeEventId}`, role: 'neq.cliente', select: 'role' }, { active }));
  },

  async setRoleParent(userId: string, parentId: string | null): Promise<Result> {
    return done(await rest('PATCH', 'event_roles', { user_id: `eq.${userId}`, event_id: `eq.${activeEventId}`, role: 'eq.rrpp', select: 'role' }, { parent_id: parentId }));
  },

  /** Owner habilita o deshabilita la venta de una pública individualmente. */
  async setPromoterSales(promoterId: string, enabled: boolean): Promise<Result> {
    return rpc('owner_set_promoter_sales', { p_event: activeEventId, p_promoter: promoterId, p_enabled: enabled });
  },

  // --- Varios a la vez (selección múltiple del panel) ---------------------------
  // Un solo pedido para todos: la base aplica los mismos permisos que de a uno (RLS) y queda auditado igual.
  async updateTicketTypes(ids: string[], patch: { active?: boolean; sellable?: boolean }): Promise<Result> {
    if (!ids.length) return ok(undefined);
    return done(await rest('PATCH', 'ticket_types', { id: inList(ids) }, toRow(patch, ['active', 'sellable'])));
  },
  async archiveTicketTypes(ids: string[]): Promise<Result> {
    if (!ids.length) return ok(undefined);
    return done(await rest('PATCH', 'ticket_types', { id: inList(ids) }, { active: false, sellable: false, archived_at: new Date().toISOString() }));
  },
  async restoreTicketTypes(ids: string[]): Promise<Result> {
    if (!ids.length) return ok(undefined);
    return done(await rest('PATCH', 'ticket_types', { id: inList(ids) }, { archived_at: null }));
  },
  async updateProducts(ids: string[], patch: { active: boolean }): Promise<Result> {
    if (!ids.length) return ok(undefined);
    return done(await rest('PATCH', 'bar_products', { id: inList(ids) }, { active: patch.active }));
  },
  async setUsersActive(userIds: string[], active: boolean): Promise<Result> {
    if (!userIds.length) return ok(undefined);
    return done(await rest('PATCH', 'event_roles', { user_id: inList(userIds), event_id: `eq.${activeEventId}`, role: 'neq.cliente', select: 'role' }, { active }));
  },
  async cancelInvitations(ids: string[]): Promise<Result> {
    if (!ids.length) return ok(undefined);
    return accounts.cancelInvitations(ids);
  },
  async unblockDnis(dnis: string[]): Promise<Result> {
    const clean = dnis.map((d) => d.replace(/\D/g, '')).filter(Boolean);
    if (!clean.length) return ok(undefined);
    return done(await rest('DELETE', 'blacklist', { event_id: `eq.${activeEventId}`, dni: inList(clean), select: 'dni' }));
  },

  // --- Borrar (DESIGN.md "CRUD + archivar") ------------------------------------
  // Solo por funciones del servidor: exigen dueño, se niegan si hay ventas o historial (el mensaje dice qué hacer)
  // y quedan en la auditoría. El DELETE directo por REST está cerrado.
  /** Borra una entrada sin ventas con todas sus tandas. Hay que mandar el nombre que escribió el dueño. */
  async deleteTicketType(id: string, confirmName: string): Promise<Result> {
    return rpc('owner_delete_ticket_type', { p_type: id, p_confirm_name: confirmName });
  },
  async deleteBatch(id: string): Promise<Result> {
    return rpc('owner_delete_batch', { p_batch: id });
  },
  async deleteProduct(id: string): Promise<Result> {
    return rpc('owner_delete_bar_product', { p_product: id });
  },
  // --- Respaldo ----------------------------------------------------------------
  async backupExport(): Promise<Result<unknown>> {
    const token = await auth.accessToken();
    if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
    try {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/backup_export`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: activeEventId }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await response.json().catch(() => ({}));
      return response.ok ? ok(data) : fail(humanDbError(response.status, data));
    } catch { return fail(humanDbError(0, {})); }
  },
};
