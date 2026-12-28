/**
 * Plan 14 · N1: venta abierta/cerrada, transferencias bancarias, grupos (repartir) y el contador
 * "¿cornudo o infiel?". Todo por funciones seguras de la base, que validan permisos.
 */
import { invalidate } from '@/lib/data/query';
import { activeEventId } from '@/config/supabase';
import { authStore } from '@/lib/data/auth';
import { request, rpc as call } from '@/lib/data/client';
import { fail, ok, type Result } from '@/lib/domain/types';
import { remoteStore } from './store';

/** Pago de Mercado Pago sugerido para una transferencia que espera confirmación. */
export interface TransferSuggestion { orderId: string; paymentId: string; amount: number; at: string; from: 'mercado_pago' | 'banco'; sameDni: boolean }

async function rpc<T = unknown>(fn: string, body: Record<string, unknown>, opts: { anon?: boolean; sync?: boolean } = { sync: true }): Promise<Result<T>> {
  const r = await call<T>(fn, body, { anon: opts.anon, timeoutMs: 15000 });
  if (r.ok && !opts.anon && opts.sync !== false) { void remoteStore.sync(); void invalidate('refs'); }
  return r;
}

export interface BoardRow {
  promoterId: string; name: string; entries: number; checkedIn: number; vipUnits: number; me: boolean;
  nextGoal: number | null; nextReward: number | null;
  /** Para los premios de entrada: cada entrada individual vale 1 y cada promo de grupo vale 2 (decisión 021). */
  rewardPoints?: number;
  /** Premios ganados y sin canjear que ya tienen su lugar guardado (decisión 024). */
  heldGoals?: string[];
  /** Solo la propia (o todas, para los dueños). */
  vipAmount?: number; vipCommission?: number; goalReward?: number; earned?: number; paid?: number; owed?: number;
}
export interface Board { mode: 'mayor' | 'acumulado'; basis: 'pagadas' | 'ingresadas'; /** La fiesta terminó: los premios sin canjear ya no se canjean. */ over?: boolean; rows: BoardRow[] }
/** Qué movió cada pública (solo dueños): personas que entraron por su link, compras pagadas y última vez que usó su cuenta. */
export interface PromoterTraffic { promoterId: string; name: string; visitors: number; orders: number; lastSeen: string | null }
export interface Goal { id: string; minCount: number; reward: number; promoterId: string | null; active: boolean; rewardTicketTypeId?: string | null; rewardQuantity?: number }

async function rest<T>(method: string, path: string, body?: unknown): Promise<Result<T>> {
  const r = await request<T>(`/rest/v1/${path}`, { method, headers: { Prefer: 'return=representation' }, body: body === undefined ? undefined : JSON.stringify(body) },
    { timeoutMs: 15000, failMessage: 'No se pudo guardar.' });
  return !r.ok && /row-level/i.test(r.error) ? fail('Solo un dueño puede hacer esto.', r.code) : r;
}

export const sales = {
  promoterPublic(code: string): Promise<Result<{ name: string; can_sell: boolean } | null>> {
    return rpc('promoter_public', { p_event: activeEventId, p_code: code }, { anon: true, sync: false });
  },
  /** Ranking de públicas (todos ven cantidades; la plata, cada uno la suya y los dueños todo). */
  async promoterBoard(): Promise<Result<Board>> {
    const r = await rpc<{ mode: Board['mode']; basis: Board['basis']; over?: boolean; rows: Record<string, any>[] }>('promoter_board', { p_event: activeEventId }, { sync: false });
    if (!r.ok) return r;
    return ok({ mode: r.value.mode, basis: r.value.basis, over: r.value.over, rows: r.value.rows.map((x) => ({
      promoterId: x.promoter_id, name: x.name, entries: x.entries, checkedIn: x.checked_in, vipUnits: x.vip_units, me: !!x.me,
      nextGoal: x.next_goal ?? null, nextReward: x.next_reward ?? null, rewardPoints: x.reward_points, heldGoals: x.held_goals,
      vipAmount: x.vip_amount, vipCommission: x.vip_commission, goalReward: x.goal_reward, earned: x.earned, paid: x.paid, owed: x.owed,
    })) });
  },
  async promoterTraffic(): Promise<Result<PromoterTraffic[]>> {
    const r = await rpc<Record<string, any>[]>('promoter_traffic', { p_event: activeEventId }, { sync: false });
    return r.ok ? ok((r.value ?? []).map((x) => ({ promoterId: x.promoter_id, name: x.name, visitors: Number(x.visitors) || 0, orders: Number(x.orders) || 0, lastSeen: x.last_seen ?? null }))) : r;
  },
  async goals(): Promise<Result<Goal[]>> {
    const r = await rest<Record<string, any>[]>('GET', `promoter_goals?event_id=eq.${activeEventId}&order=min_count`);
    return r.ok ? ok(r.value.map((g) => ({ id: g.id, minCount: g.min_count, reward: g.reward, promoterId: g.promoter_id, active: g.active, rewardTicketTypeId: g.reward_ticket_type_id, rewardQuantity: g.reward_quantity }))) : r;
  },
  async addGoal(minCount: number, reward: number, promoterId: string | null, rewardTicketTypeId?: string, rewardQuantity = 1): Promise<Result> {
    if (!(minCount > 0) || !(reward >= 0)) return fail('Poné una cantidad mayor a 0 y un premio.');
    if (!reward && !rewardTicketTypeId) return fail('Elegí dinero, una entrada o una mesa como premio.');
    const r = await rest('POST', 'promoter_goals', { event_id: activeEventId, min_count: minCount, reward, promoter_id: promoterId, reward_ticket_type_id: rewardTicketTypeId || null, reward_quantity: rewardQuantity });
    return r.ok ? ok(undefined) : r;
  },
  async setGoalActive(id: string, active: boolean): Promise<Result> {
    const r = await rest('PATCH', `promoter_goals?id=eq.${id}`, { active, updated_at: new Date().toISOString() });
    return r.ok ? ok(undefined) : r;
  },
  /** Borrar un objetivo que nadie ganó todavía. Si ya lo ganaron, el servidor se niega (se pausa). */
  async deleteGoal(id: string): Promise<Result> {
    const r = await rpc('owner_delete_goal', { p_goal: id });
    return r.ok ? ok(undefined) : r;
  },
  /** Registrar un pago hecho a una pública (liquidación). */
  async payPromoter(promoterId: string, amount: number, note?: string): Promise<Result> {
    if (!(amount > 0)) return fail('El monto tiene que ser mayor a 0.');
    // Pasa por una función del servidor: solo dueños, sin pagar de más y con registro en la auditoría.
    const r = await rpc<string>('owner_pay_promoter', { p_event: activeEventId, p_promoter: promoterId, p_amount: amount, p_note: note || null });
    return r.ok ? ok(undefined) : r;
  },
  /** Pago a una pública en consumo de barra: mismo tope que en plata; le queda un saldo a su nombre en "Mis beneficios". */
  async payPromoterCredit(promoterId: string, amount: number, note?: string): Promise<Result<{ token: string }>> {
    if (!(amount > 0)) return fail('El monto tiene que ser mayor a 0.');
    const r = await rpc<{ token: string }>('owner_pay_promoter_credit', { p_event: activeEventId, p_promoter: promoterId, p_amount: amount, p_note: note || null });
    return r.ok ? ok({ token: r.value.token }) : r;
  },
  /** Vista previa de un cupón en el checkout: cuánto descuenta y si todavía se puede usar. */
  async couponPreview(code: string, subtotal: number): Promise<Result<{ ok: boolean; code?: string; discount?: number }>> {
    return rpc('coupon_preview', { p_event: activeEventId, p_code: code, p_subtotal: subtotal }, { sync: false });
  },
  /** Abrir, cerrar o programar la apertura de la venta (solo dueños). */
  setSaleStatus(status: 'en_venta' | 'pausada' | 'programada', opensAt?: string) {
    return rpc('set_sale_status', { p_event: activeEventId, p_status: status, p_opens_at: opensAt ?? null });
  },
  /** El comprador avisa que ya transfirió: la reserva no vence sola hasta que la revisen. */
  reportTransfer(orderId: string) { return rpc('report_transfer', { p_order: orderId }); },
  /** El comprador cancela su compra pendiente (libera el lugar y el cupón) para empezar de nuevo. */
  cancelPendingOrder(orderId: string) { return rpc('cancel_pending_order', { p_order: orderId }); },
  /** Un dueño confirma que la plata llegó: se emiten las entradas. */
  async confirmTransfer(orderId: string): Promise<Result<string>> {
    const r = await rpc<string>('confirm_transfer', { p_order: orderId });
    if (!r.ok) return r;
    if (r.value === 'sin_cupo') return fail('Ya no quedaba lugar: la compra quedó anulada y hay que devolver la transferencia.');
    // Solo estos dos resultados significan que las entradas están emitidas; cualquier otro es un problema que el dueño tiene que ver.
    if (r.value !== 'aprobado' && r.value !== 'repetido') return fail(`No se pudieron emitir las entradas (${r.value}). Revisá la compra antes de avisarle a la persona.`);
    return r;
  },
  rejectTransfer(orderId: string) { return rpc('reject_transfer', { p_order: orderId }); },
  /** Para cada transferencia que espera pago, el pago de Mercado Pago que más probablemente le corresponde. */
  async transferSuggestions(): Promise<Result<TransferSuggestion[]>> {
    const r = await rpc<any[]>('transfer_suggestions', { p_event: activeEventId }, { sync: false });
    if (!r.ok) return r;
    return ok((Array.isArray(r.value) ? r.value : []).map((x) => ({
      orderId: String(x.order_id), paymentId: String(x.pago), amount: Number(x.monto) || 0, at: String(x.hora),
      from: x.origen === 'mercado_pago' ? 'mercado_pago' as const : 'banco' as const, sameDni: x.mismo_dni === true,
    })));
  },
  settleBalance(orderId: string, amount: number, method: 'efectivo' | 'transferencia', reference: string) {
    return rpc('settle_order_balance', { p_order: orderId, p_amount: amount, p_method: method, p_reference: reference });
  },
  claimGoalReward(goalId: string) { return rpc<string>('claim_goal_reward', { p_goal: goalId }); },
  async myGoalAwards(): Promise<Result<string[]>> {
    const uid = authStore.snapshot()?.id;
    if (!uid) return fail('Ingresá con tu cuenta.');
    const r = await rest<{ goal_id: string }[]>('GET',`goal_awards?select=goal_id&promoter_id=eq.${uid}`);
    return r.ok ? ok(r.value.map((a) => a.goal_id)) : r;
  },
  /** Anular una compra (dueños): pendiente se cancela; pagada deja sin efecto las entradas. `refunded` = ya se devolvió la plata a mano. */
  voidOrder(orderId: string, refunded: boolean, note?: string) {
    return rpc<string>('void_order', { p_order: orderId, p_refunded: refunded, p_note: note || null });
  },
  /** Repartir: pasar N lugares del grupo a otra persona, con su propio QR. */
  splitPass(passId: string, count: number, to: { name: string; email: string; dni: string }) {
    return rpc<string>('split_pass', { p_pass: passId, p_count: count, p_to_email: to.email, p_to_name: to.name, p_to_dni: to.dni });
  },
  /** Contador público: solo totales. */
  async vibeCounts(): Promise<Result<{ cornudo: number; infiel: number }>> {
    const r = await rpc<{ cornudo: number; infiel: number }>('vibe_counts', { p_event: activeEventId }, { anon: true });
    return r.ok ? ok({ cornudo: Number(r.value?.cornudo ?? 0), infiel: Number(r.value?.infiel ?? 0) }) : r;
  },
};
