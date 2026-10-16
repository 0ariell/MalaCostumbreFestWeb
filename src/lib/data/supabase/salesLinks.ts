import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface SalesLinkPreview {
  token: string;
  total: number;
  payNow: number;
  balance: number;
  promoterCode: string;
  items: { ticketTypeId: string; quantity: number; name: string; fullAmount: number }[];
}

async function rpc<T>(fn: string, body: unknown, authenticated: boolean): Promise<Result<T>> {
  const token = authenticated ? await auth.accessToken() : null;
  if (authenticated && !token) return fail('Ingresá con tu cuenta del equipo.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: { apikey: supabaseKey, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    return res.ok ? ok(data as T) : fail(data?.message || 'No se pudo preparar el link.');
  } catch { return fail('No hay conexión. Probá nuevamente.'); }
}

export const salesLinks = {
  create(promoterId: string, items: { ticketTypeId: string; quantity: number; deposit?: number }[]) {
    return rpc<string>('create_sales_link', { p_event: activeEventId, p_promoter: promoterId, p_items: items }, true);
  },
  preview(token: string) { return rpc<SalesLinkPreview>('sales_link_preview', { p_token: token }, false); },
};
