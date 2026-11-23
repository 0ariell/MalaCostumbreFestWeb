/**
 * Beneficios (plan 14 · N3): los dueños regalan por link QR de entrada, saldo, productos o descuentos.
 * Quien abre el link lo reclama con su cuenta y lo canjea en "Mis beneficios".
 */
import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth, authStore } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import { remoteStore } from './store';

export type BenefitKind = 'entrada' | 'saldo' | 'producto' | 'descuento';
export interface Benefit {
  id: string; title: string; kind: BenefitKind; quantity: number; amount: number | null; pct: number | null;
  typeName?: string; productName?: string; category?: string | null; note?: string | null; claimUntil?: string | null; createdAt: string;
  links: BenefitLink[];
}
export interface BenefitLink { id: string; token: string; claimedBy: string | null; claimedAt: string | null; redeemedAt: string | null; revoked: boolean }
export interface MyBenefit { linkId: string; title: string; kind: BenefitKind; quantity: number; amount: number | null; pct: number | null; typeName?: string; productName?: string; category?: string | null; redeemedAt: string | null; revoked: boolean }
export interface BenefitPreview { state: 'disponible' | 'reclamado' | 'vencido' | 'anulado' | 'no_existe'; title?: string; kind?: BenefitKind; quantity?: number; amount?: number | null; pct?: number | null; typeName?: string; productName?: string; mine?: boolean }

const PENDING_KEY = 'mc-beneficio';

async function call<T>(method: string, path: string, body?: unknown, needAuth = true): Promise<Result<T>> {
  const token = await auth.accessToken();
  if (needAuth && !token) return fail('Ingresá con tu cuenta.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      method, headers: { apikey: supabaseKey, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return fail(String(data?.message || 'No se pudo completar. Probá de nuevo.'));
    return ok(data as T);
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}

export const benefitLink = (token: string) => `${location.origin}/beneficio?c=${token}`;

/**
 * Texto para pegar en el chat con el cliente. Un solo link: "Mensaje: link" (si hay mensaje).
 * Varios links: solo los links, cada uno en su párrafo (el mensaje no va, para no repetirlo).
 */
export function shareText(message: string | null | undefined, links: string[]): { text: string; withoutMessage: boolean } {
  const msg = (message ?? '').trim();
  if (links.length === 1) return { text: msg ? `${msg}${/[:.!?¡¿]$/.test(msg) ? ' ' : ': '}${links[0]}` : links[0], withoutMessage: false };
  return { text: links.join('\n\n'), withoutMessage: !!msg };
}

export const benefits = {
  async create(input: { title: string; kind: BenefitKind; links: number; ticketTypeId?: string; batchId?: string; quantity?: number; amount?: number; productId?: string; pct?: number; category?: string; note?: string; claimUntil?: string }): Promise<Result<string[]>> {
    return call<string[]>('POST', 'rpc/create_benefit_v2', {
      p_event: activeEventId, p_title: input.title, p_kind: input.kind, p_links: input.links, p_ticket_type: input.ticketTypeId ?? null,
      p_quantity: input.quantity ?? 1, p_amount: input.amount ?? null, p_product: input.productId ?? null, p_pct: input.pct ?? null,
      p_category: input.category ?? null, p_note: input.note ?? null, p_claim_until: input.claimUntil ?? null,
      p_batch: input.batchId ?? null,
    });
  },
  async list(): Promise<Result<Benefit[]>> {
    const r = await call<Record<string, any>[]>('GET', `benefits?event_id=eq.${activeEventId}&select=*,ticket_types(name),batches(name),bar_products(name),benefit_links(*)&order=created_at.desc`);
    if (!r.ok) return r;
    return ok(r.value.map((b) => ({
      id: b.id, title: b.title, kind: b.kind, quantity: b.quantity, amount: b.amount, pct: b.pct, typeName: b.batches?.name ? `${b.ticket_types?.name} · ${b.batches.name}` : b.ticket_types?.name, productName: b.bar_products?.name,
      category: b.category, note: b.note, claimUntil: b.claim_until, createdAt: b.created_at,
      links: (b.benefit_links ?? []).map((l: any) => ({ id: l.id, token: l.token, claimedBy: l.claimed_by, claimedAt: l.claimed_at, redeemedAt: l.redeemed_at, revoked: l.revoked }))
        .sort((x: BenefitLink, y: BenefitLink) => x.token.localeCompare(y.token)),
    })));
  },
  async revoke(linkId: string): Promise<Result> {
    const r = await call('POST', 'rpc/revoke_benefit_link', { p_link: linkId });
    return r.ok ? ok(undefined) : r;
  },
  /** Borrar un beneficio que nadie reclamó (se lleva sus links libres). El servidor se niega si alguno se usó. */
  async remove(id: string): Promise<Result> {
    const r = await call('POST', 'rpc/owner_delete_benefit', { p_benefit: id });
    return r.ok ? ok(undefined) : r;
  },
  async preview(token: string): Promise<Result<BenefitPreview>> {
    const r = await call<Record<string, any>>('POST', 'rpc/benefit_preview', { p_token: token }, false);
    if (!r.ok) return r;
    const v = r.value;
    return ok({ state: v.state, title: v.title, kind: v.kind, quantity: v.quantity, amount: v.amount, pct: v.pct, typeName: v.type_name, productName: v.product_name, mine: !!v.mine });
  },
  async claim(token: string): Promise<Result<string>> {
    const r = await call<string>('POST', 'rpc/claim_benefit', { p_token: token });
    if (r.ok) benefits.clearPending();
    return r;
  },
  async mine(): Promise<Result<MyBenefit[]>> {
    const uid = authStore.snapshot()?.id;
    if (!uid) return fail('Ingresá con tu cuenta.');
    const r = await call<Record<string, any>[]>('GET', `benefit_links?claimed_by=eq.${uid}&event_id=eq.${activeEventId}&select=id,redeemed_at,revoked,benefits(title,kind,quantity,amount,pct,category,ticket_types(name),bar_products(name))&order=claimed_at.desc`);
    if (!r.ok) return r;
    return ok(r.value.map((l) => ({
      linkId: l.id, redeemedAt: l.redeemed_at, revoked: l.revoked, title: l.benefits?.title, kind: l.benefits?.kind, quantity: l.benefits?.quantity,
      amount: l.benefits?.amount, pct: l.benefits?.pct, category: l.benefits?.category, typeName: l.benefits?.ticket_types?.name, productName: l.benefits?.bar_products?.name,
    })));
  },
  async redeem(linkId: string): Promise<Result> {
    const r = await call('POST', 'rpc/redeem_benefit', { p_link: linkId });
    if (r.ok) void remoteStore.refresh(true);
    return r.ok ? ok(undefined) : r;
  },
  /** Si alguien abre el link sin cuenta, el código se guarda para reclamarlo apenas ingrese. */
  setPending(token: string) { try { localStorage.setItem(PENDING_KEY, token); } catch { /* */ } },
  getPending(): string | null { try { return localStorage.getItem(PENDING_KEY); } catch { return null; } },
  clearPending() { try { localStorage.removeItem(PENDING_KEY); } catch { /* */ } },
};

/** Texto corto de qué es el beneficio. */
export function describeBenefit(b: { kind?: BenefitKind; quantity?: number; amount?: number | null; pct?: number | null; typeName?: string; productName?: string; category?: string | null }): string {
  const m = (n: number) => `$${n.toLocaleString('es-AR')}`;
  switch (b.kind) {
    case 'entrada': return `${b.quantity && b.quantity > 1 ? `${b.quantity} × ` : ''}${b.typeName ?? 'Entrada'}`;
    case 'saldo': return `${m(b.amount ?? 0)} de saldo para la barra`;
    case 'producto': return `${b.quantity && b.quantity > 1 ? `${b.quantity} × ` : ''}${b.productName ?? 'Producto'} en la barra`;
    case 'descuento': return `${b.pct ? `${b.pct}%` : m(b.amount ?? 0)} de descuento en la barra${b.category ? ` (${b.category})` : ''}`;
    default: return 'Beneficio';
  }
}
