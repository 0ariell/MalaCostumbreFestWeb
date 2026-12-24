/**
 * Escrituras del catálogo desde el panel (etapa 2.2 del plan maestro).
 * Van directo a la API REST de Supabase con la sesión del usuario: la base decide
 * con RLS (solo el owner del evento puede escribir) y cada cambio queda en la
 * auditoría por triggers (migración 20261013135713_owner_configura_desde_panel).
 */
import { activeEventId } from '@/config/supabase';
import { request } from '@/lib/data/client';
import { remoteStore } from './store';
import { getQuery, invalidate } from '@/lib/data/query';
import type { Refs } from '@/lib/data/refs';
import { accounts } from './accounts';
import { isExtra } from '@/lib/domain/extras';
import { fail, ok, type Batch, type EventInfo, type ExtraKind, type Result, type Role, type Settings, type TicketType } from '@/lib/domain/types';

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
  if (code === 'MC401') return 'Tiene que quedar al menos un dueño con acceso.'; // docs/errores.md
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
  if ((code === '22023' || /^MC\d{3}$/.test(code ?? '')) && body.message) return body.message; // mensajes propios de la base
  if (status === 0) return 'No hay conexión. Revisá tu internet y probá de nuevo.';
  return 'No se pudo guardar. Probá de nuevo en un momento.';
}

/** Código del cliente único → estado HTTP que entiende `humanDbError`. */
const STATUS_OF: Record<string, number> = { PGRST301: 401, '42501': 403, OFFLINE: 0 };

/** Llamada por el cliente único con los mensajes del panel (`humanDbError`); conserva el código. */
async function db<T>(path: string, init: RequestInit, table = '', timeoutMs = 15000): Promise<Result<T>> {
  const r = await request<T>(path, init, { timeoutMs });
  if (r.ok) return r;
  return fail(humanDbError(STATUS_OF[r.code ?? ''] ?? 400, { code: r.code, message: r.error }, table), r.code);
}
const post = <T,>(fn: string, body: Record<string, unknown>, table = '', timeoutMs = 15000) =>
  db<T>(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) }, table, timeoutMs);

async function rest(method: 'POST' | 'PATCH' | 'DELETE', table: string, query: Record<string, string>, body?: unknown): Promise<Result<unknown[]>> {
  const r = await db<unknown>(`/rest/v1/${table}?${new URLSearchParams(query)}`, {
    method, headers: { Prefer: 'return=representation' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, table);
  if (!r.ok) return r;
  const rows = Array.isArray(r.value) ? r.value : [];
  // Con RLS, un cambio sin permiso no da error: simplemente no toca ninguna fila.
  if (rows.length === 0) return fail('No se guardó: no tenés permiso o el dato ya no existe. Recargá la página.');
  return ok(rows);
}

/** Filtro "uno de estos" de PostgREST. Solo ids y DNI (sin comas ni paréntesis). */
const inList = (ids: string[]) => `in.(${ids.filter((x) => /^[0-9a-zA-Z-]+$/.test(x)).join(',')})`;

async function done(r: Result<unknown[]>): Promise<Result> {
  if (!r.ok) return r;
  // Solo lo que cambió (no toda la base): ahorra tráfico de Supabase.
  // Y los datos básicos compartidos (F5.4), que leen las secciones que ya no usan "toda la base".
  await Promise.all([remoteStore.sync(), invalidate('refs')]);
  return ok(undefined);
}

async function rpc(fn: string, body: Record<string, unknown>, table = ''): Promise<Result> {
  const r = await post(fn, body, table);
  if (!r.ok) return r;
  await Promise.all([remoteStore.sync(), invalidate('refs')]);
  return ok(undefined);
}

/** Después de bloquear o desbloquear: también las listas de bloqueados que piden las pantallas (F5.4). */
async function blocked(r: Result<unknown[]>): Promise<Result> {
  const out = await done(r);
  if (out.ok) await invalidate('bloqueados');
  return out;
}

const positive = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const nonNegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** Ajustes editables desde Datos del evento y Públicas. Los demás usan sus propias operaciones. */
const SETTINGS_KEYS = ['mpFeePct', 'reservationMinutes', 'transferDeadlineHours', 'depositDueTime', 'sectorCapacity', 'transferAlias', 'transferHolder', 'transferBank', 'transferCbu', 'transferReservationMinutes', 'goalMode', 'goalBasis', 'siteGateEnabled', 'siteGateUntil', 'cover', 'barEnabled', 'doorEnabled', 'venuePlan'] as const;
const EVENT_COLS = ['name', 'venue', 'address', 'capacity', 'doorsOpen', 'minAge', 'status', 'endsAt'] as const;
// El orden (sort_order) no se manda: lo asigna la base con un bloqueo, para que dos dueños
// creando a la vez no generen tandas con el mismo orden.
export const TYPE_COLS = ['name', 'kind', 'description', 'peoplePerUnit', 'barCredit', 'maxPerOrder', 'sector', 'vip', 'active', 'sellable', 'groupPass', 'detail', 'cardIcon', 'sortOrder', 'commissionPct', 'archivedAt', 'allowDeposit', 'extraKind', 'choices'] as const;
const BATCH_COLS = ['name', 'description', 'price', 'serviceFee', 'quota', 'free', 'barCredit', 'entryUntil', 'maxPerDni', 'closesAt'] as const;

type NewTicketType = Pick<TicketType, 'name' | 'kind' | 'description' | 'peoplePerUnit' | 'barCredit' | 'maxPerOrder'>;
export interface NewExtra { kind: ExtraKind; name: string; price: number; quota: number; max: number; free: boolean; sellable: boolean; description: string; variants: string[]; /** Hasta cuándo se vende (el bus: antes de salir). */ closesAt?: string | null }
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
    const settings = toRow(patch, SETTINGS_KEYS);
    if (!Object.keys(settings).length) return ok(undefined);
    return rpc('patch_event_settings', { p_event: activeEventId, p_patch: settings });
  },

  /** Devuelve el id de la entrada nueva (para agregarle tandas o detalles enseguida). */
  async createTicketType(input: NewTicketType, first: NewBatch): Promise<Result<{ id: string }>> {
    if (!input.name.trim()) return fail('Ponele un nombre a la entrada.');
    if (!first.free && !positive(first.price)) return fail('Ponele un precio mayor a 0, o marcala gratis.');
    if (!positive(first.quota)) return fail('El cupo tiene que ser mayor a 0.');
    // Gratis: la base pide un precio, pero no se cobra (unitPrice da 0).
    if (first.free) first = { ...first, price: first.price || 1 };
    const r = await post<string>('create_ticket_type_with_batch', {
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
    if (!r.ok) return r;
    await Promise.all([remoteStore.sync(), invalidate('refs')]);
    return ok({ id: String(r.value) });
  },

  /** Alta de un adicional (uno por variante) en una sola operación: nunca queda a la venta como entrada (decisión 023). */
  async createExtra(x: NewExtra): Promise<Result<string[]>> {
    if (!x.name.trim()) return fail('Ponele un nombre al adicional.');
    if (!x.free && !positive(x.price)) return fail('Ponele un precio mayor a 0, o marcalo gratis.');
    if (!positive(x.quota)) return fail('El cupo tiene que ser mayor a 0.');
    const r = await post<string[]>('create_extra_with_batch', {
      p_event: activeEventId, p_extra_kind: x.kind, p_name: x.name.trim(), p_max_per_order: x.max, p_price: x.price, p_quota: x.quota,
      p_free: x.free, p_sellable: x.sellable, p_description: x.description.trim(), p_variants: x.variants,
    }, 'ticket_types');
    if (!r.ok) return r;
    // Ya existe aunque falle lo que sigue: que se vea en la lista para poder terminarlo.
    const refresh = () => Promise.all([remoteStore.sync(), invalidate('refs')]);
    if (x.closesAt) {
      const c = await done(await rest('PATCH', 'batches', { ticket_type_id: `in.(${r.value.join(',')})` }, { closes_at: x.closesAt }));
      if (!c.ok) { await refresh(); return fail(`${x.name.trim()} se creó, pero no se guardó hasta cuándo se vende. Cargalo tocando su precio.`); }
    }
    await refresh();
    return ok(r.value);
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

  /** Devuelve el id de la tanda nueva. */
  async createBatch(ticketTypeId: string, input: NewBatch): Promise<Result<{ id: string }>> {
    if (!input.free && !positive(input.price)) return fail('El precio tiene que ser mayor a 0, o marcala gratis.');
    if (!positive(input.quota)) return fail('El cupo tiene que ser mayor a 0.');
    if (input.free) input = { ...input, price: input.price || 1 };
    const r = await rest('POST', 'batches', { select: 'id' }, { ticket_type_id: ticketTypeId, ...toRow({ ...input, name: input.name.trim() }, BATCH_COLS) });
    const d = await done(r);
    return d.ok && r.ok ? ok({ id: String((r.value[0] as { id: string }).id) }) : (d as Result<never>);
  },

  async updateBatch(id: string, patch: Partial<Batch>): Promise<Result> {
    // Aviso rápido con lo último que se conoce (la base igual lo frena con su propia regla: humanDbError 23514).
    const b = getQuery<Refs>('refs').data?.batches.find((x) => x.id === id);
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
    return blocked(await rest('POST', 'blacklist', { select: 'dni' }, { event_id: activeEventId, dni, name: input.name.trim(), reason: input.reason.trim() }));
  },

  async unblockDni(dni: string): Promise<Result> {
    return blocked(await rest('DELETE', 'blacklist', { event_id: `eq.${activeEventId}`, dni: `eq.${dni}`, select: 'dni' }));
  },

  // --- Equipo ---------------------------------------------------------------
  async inviteUser(input: { name: string; email: string; role: Role; parentId?: string }): Promise<Result<{ applied: boolean }>> {
    const email = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('Revisá el mail.');
    if (input.role === 'cliente') return fail('Elegí un rol del equipo.');
    const res = await rest('POST', 'event_invitations', { select: 'id,accepted_at' },
      { event_id: activeEventId, email, name: input.name.trim(), role: input.role, parent_id: input.role === 'rrpp' ? input.parentId || null : null });
    if (!res.ok && res.error === DUPLICATE.event_invitations) {
      const r = await post<{ applied?: boolean }>('owner_reinvite_team_member', { p_event: activeEventId, p_email: email, p_role: input.role,
        p_name: input.name.trim(), p_parent: input.role === 'rrpp' ? input.parentId || null : null });
      if (!r.ok) return r;
      await Promise.all([remoteStore.sync(), invalidate('refs')]);
      return ok({ applied: !!r.value?.applied });
    }
    if (!res.ok) return res;
    // El trigger la aplica al instante si la persona ya tenía cuenta: se vuelve a leer para saberlo.
    const created = res.value[0] as { id: string; accepted_at?: string | null };
    const id = created.id;
    await Promise.all([remoteStore.sync(), invalidate('refs')]);
    if (created.accepted_at) return ok({ applied: true });
    const again = await db<{ accepted_at: string | null }[]>(`/rest/v1/event_invitations?${new URLSearchParams({ select: 'accepted_at', id: `eq.${id}` })}`, { method: 'GET' }, 'event_invitations');
    return ok({ applied: again.ok && !!again.value?.[0]?.accepted_at });
  },

  /** "Cancelar invitación": por la función auditada (ya no hay DELETE directo sobre la tabla). */
  cancelInvitation: (id: string): Promise<Result> => accounts.cancelInvitation(id),

  async resendInvitation(invitationId: string): Promise<Result<{ email: string; role?: string }>> {
    const r = await post<{ email?: string; role?: string } | null>('owner_resend_team_invitation', { p_invitation: invitationId });
    if (!r.ok) return r;
    await Promise.all([remoteStore.sync(), invalidate('refs')]);
    return ok({ email: r.value?.email || '', role: r.value?.role });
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
    // Primero las entradas: la base no deja archivar un adicional mientras una entrada vigente obligue a elegirlo.
    const extras = new Set(remoteStore.get().ticketTypes.filter(isExtra).map((t) => t.id));
    const groups = [ids.filter((id) => !extras.has(id)), ids.filter((id) => extras.has(id))].filter((g) => g.length);
    let r: Result = ok(undefined);
    for (const g of groups) if (r.ok) r = await done(await rest('PATCH', 'ticket_types', { id: inList(g) }, { active: false, sellable: false, archived_at: new Date().toISOString() }));
    return r;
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
    return blocked(await rest('DELETE', 'blacklist', { event_id: `eq.${activeEventId}`, dni: inList(clean), select: 'dni' }));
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
  backupExport(): Promise<Result<unknown>> {
    return post<unknown>('backup_export', { p_event: activeEventId }, '', 30000);
  },

};
