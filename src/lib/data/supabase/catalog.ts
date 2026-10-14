/**
 * Escrituras del catálogo desde el panel (etapa 2.2 del plan maestro).
 * Van directo a la API REST de Supabase con la sesión del usuario: la base decide
 * con RLS (solo el owner del evento puede escribir) y cada cambio queda en la
 * auditoría por triggers (migración 20261013135713_owner_configura_desde_panel).
 */
import { supabaseUrl, supabaseKey, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { remoteStore } from './store';
import { fail, ok, type Batch, type CommissionRule, type EventInfo, type Result, type Role, type Settings, type TicketType } from '@/lib/domain/types';

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const isUuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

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

async function done(r: Result<unknown[]>): Promise<Result> {
  if (!r.ok) return r;
  // Solo lo que cambió (no toda la base): ahorra tráfico de Supabase.
  await remoteStore.sync();
  return ok(undefined);
}

const positive = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const nonNegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** Todas las claves de ajustes del evento (plan 14 suma sectores, transferencia y apertura programada). */
export const SETTINGS_KEYS = ['mpFeePct', 'reservationMinutes', 'transferDeadlineHours', 'qrRotationSeconds', 'sectorCapacity', 'transferAlias', 'transferHolder', 'transferBank', 'transferCbu', 'transferReservationMinutes', 'saleOpensAt', 'goalMode', 'goalBasis'] as const;
export const EVENT_COLS = ['name', 'venue', 'address', 'capacity', 'doorsOpen', 'status'] as const;
// El orden (sort_order) no se manda: lo asigna la base con un bloqueo, para que dos dueños
// creando a la vez no generen tandas con el mismo orden.
export const TYPE_COLS = ['name', 'kind', 'description', 'peoplePerUnit', 'barCredit', 'maxPerOrder', 'sector', 'vip', 'active', 'sellable', 'groupPass', 'detail', 'sortOrder', 'commissionPct'] as const;
export const BATCH_COLS = ['name', 'price', 'serviceFee', 'quota', 'free', 'barCredit', 'entryUntil', 'maxPerDni'] as const;
export const RULE_COLS = ['name', 'beneficiary', 'ticketTypeId', 'batchId', 'promoterId', 'calc', 'tiers', 'appliesTo', 'requiresCheckIn', 'active'] as const;

export type NewTicketType = Pick<TicketType, 'name' | 'kind' | 'description' | 'peoplePerUnit' | 'barCredit' | 'maxPerOrder'>;
export type NewBatch = Pick<Batch, 'name' | 'price' | 'quota' | 'serviceFee'>;

export const catalog = {
  async updateEvent(patch: Partial<EventInfo>): Promise<Result> {
    if (patch.capacity !== undefined && !positive(patch.capacity)) return fail('El aforo tiene que ser mayor a 0.');
    if (patch.name !== undefined && !patch.name.trim()) return fail('El evento necesita un nombre.');
    return done(await rest('PATCH', 'events', { id: `eq.${activeEventId}` }, toRow(patch, EVENT_COLS)));
  },

  async updateSettings(patch: Partial<Settings>): Promise<Result> {
    const current = remoteStore.get().settings;
    // Se manda el objeto completo: hay que incluir todas las claves conocidas para no borrar ninguna.
    const settings = toRow({ ...current, ...patch }, SETTINGS_KEYS);
    if (Object.values(settings).some((v) => typeof v === 'number' && !nonNegative(v))) return fail('Los ajustes no pueden ser negativos.');
    const cap = (settings.sector_capacity ?? {}) as Record<string, unknown>;
    if (Object.values(cap).some((v) => !nonNegative(v))) return fail('Los topes por sector no pueden ser negativos.');
    return done(await rest('PATCH', 'events', { id: `eq.${activeEventId}` }, { settings }));
  },

  async createTicketType(input: NewTicketType, first: NewBatch): Promise<Result> {
    if (!input.name.trim()) return fail('Ponele un nombre a la entrada.');
    if (!positive(first.price)) return fail('La primera tanda necesita un precio mayor a 0.');
    if (!positive(first.quota)) return fail('La primera tanda necesita un cupo mayor a 0.');
    const created = await rest('POST', 'ticket_types', { select: 'id' }, { event_id: activeEventId, ...toRow({ ...input, name: input.name.trim() }, TYPE_COLS) });
    if (!created.ok) return created;
    const typeId = (created.value[0] as { id: string }).id;
    const batch = await rest('POST', 'batches', { select: 'id' }, { ticket_type_id: typeId, ...toRow({ ...first, name: first.name.trim() }, BATCH_COLS) });
    if (!batch.ok) {
      // Sin tanda no se puede vender: se deshace el tipo para no dejarlo a medias.
      await rest('DELETE', 'ticket_types', { id: `eq.${typeId}` });
      return batch;
    }
    return done(batch);
  },

  async updateTicketType(id: string, patch: Partial<TicketType>): Promise<Result> {
    if (patch.maxPerOrder !== undefined && !positive(patch.maxPerOrder)) return fail('El máximo por compra tiene que ser al menos 1.');
    if (patch.barCredit !== undefined && !nonNegative(patch.barCredit)) return fail('El saldo de barra no puede ser negativo.');
    return done(await rest('PATCH', 'ticket_types', { id: `eq.${id}` }, toRow(patch, TYPE_COLS)));
  },

  async createBatch(ticketTypeId: string, input: NewBatch): Promise<Result> {
    if (!positive(input.price)) return fail('El precio tiene que ser mayor a 0.');
    if (!positive(input.quota)) return fail('El cupo tiene que ser mayor a 0.');
    return done(await rest('POST', 'batches', { select: 'id' }, { ticket_type_id: ticketTypeId, ...toRow({ ...input, name: input.name.trim() }, BATCH_COLS) }));
  },

  async updateBatch(id: string, patch: Partial<Batch>): Promise<Result> {
    const b = remoteStore.get().batches.find((x) => x.id === id);
    if (b && patch.quota !== undefined && patch.quota < b.sold + b.reserved) return fail(`El cupo no puede ser menor a lo vendido o reservado (${b.sold + b.reserved}).`);
    if (patch.price !== undefined && !positive(patch.price)) return fail('El precio tiene que ser mayor a 0.');
    return done(await rest('PATCH', 'batches', { id: `eq.${id}` }, toRow(patch, BATCH_COLS)));
  },

  async saveRule(rule: CommissionRule): Promise<Result> {
    if (!rule.tiers.length || rule.tiers.some((t) => t.value < 0 || t.from < 0)) return fail('Revisá los escalones: no pueden ser negativos.');
    const row = toRow({ ...rule, ticketTypeId: rule.ticketTypeId || null, batchId: rule.batchId || null, promoterId: rule.promoterId || null }, RULE_COLS);
    const exists = isUuid(rule.id) && remoteStore.get().rules.some((r) => r.id === rule.id);
    return done(exists
      ? await rest('PATCH', 'commission_rules', { id: `eq.${rule.id}` }, row)
      : await rest('POST', 'commission_rules', { select: 'id' }, { event_id: activeEventId, ...row }));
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
    if (!res.ok) return res;
    // El trigger la aplica al instante si la persona ya tenía cuenta: se vuelve a leer para saberlo.
    const id = (res.value[0] as { id: string }).id;
    await remoteStore.sync();
    const inv = remoteStore.get().invitations.find((i) => i.id === id);
    return ok({ applied: !!inv?.acceptedAt });
  },

  async cancelInvitation(id: string): Promise<Result> {
    return done(await rest('DELETE', 'event_invitations', { id: `eq.${id}`, select: 'id' }));
  },

  async setUserActive(userId: string, active: boolean): Promise<Result> {
    return done(await rest('PATCH', 'event_roles', { user_id: `eq.${userId}`, event_id: `eq.${activeEventId}`, role: 'neq.cliente', select: 'role' }, { active }));
  },

  async setRoleParent(userId: string, parentId: string | null): Promise<Result> {
    return done(await rest('PATCH', 'event_roles', { user_id: `eq.${userId}`, event_id: `eq.${activeEventId}`, role: 'eq.rrpp', select: 'role' }, { parent_id: parentId }));
  },

  async updatePromoter(userId: string, patch: { guestQuota?: number; cashLimit?: number }): Promise<Result> {
    if (patch.guestQuota !== undefined && !nonNegative(patch.guestQuota)) return fail('El cupo de invitados no puede ser negativo.');
    if (patch.cashLimit !== undefined && !nonNegative(patch.cashLimit)) return fail('El tope de efectivo no puede ser negativo.');
    return done(await rest('PATCH', 'promoters', { user_id: `eq.${userId}`, event_id: `eq.${activeEventId}`, select: 'user_id' }, toRow(patch, ['guestQuota', 'cashLimit'])));
  },

  // --- Borrar lo cargado por error -------------------------------------------
  async deleteTicketType(id: string): Promise<Result> {
    return done(await rest('DELETE', 'ticket_types', { id: `eq.${id}`, select: 'id' }));
  },
  async deleteBatch(id: string): Promise<Result> {
    return done(await rest('DELETE', 'batches', { id: `eq.${id}`, select: 'id' }));
  },
  async deleteProduct(id: string): Promise<Result> {
    return done(await rest('DELETE', 'bar_products', { id: `eq.${id}`, select: 'id' }));
  },
  async deleteRule(id: string): Promise<Result> {
    return done(await rest('DELETE', 'commission_rules', { id: `eq.${id}`, select: 'id' }));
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
