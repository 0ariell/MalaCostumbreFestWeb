import { activeEventId } from '@/config/supabase';
import { rpc as call } from '@/lib/data/client';
import { fail, type Result } from '@/lib/domain/types';

export interface SalesLinkPreview {
  token: string;
  total: number;
  payNow: number;
  balance: number;
  promoterCode: string;
  items: { ticketTypeId: string; quantity: number; name: string; fullAmount: number }[];
}

async function rpc<T>(fn: string, body: Record<string, unknown>, authenticated: boolean): Promise<Result<T>> {
  const r = await call<T>(fn, body, { anon: !authenticated, timeoutMs: 15000, failMessage: 'No se pudo preparar el link.', offlineMessage: 'No hay conexión. Probá nuevamente.' });
  return !r.ok && r.code === 'PGRST301' ? fail('Ingresá con tu cuenta del equipo.', r.code) : r;
}

export const salesLinks = {
  create(promoterId: string, items: { ticketTypeId: string; quantity: number; deposit?: number }[]) {
    return rpc<string>('create_sales_link', { p_event: activeEventId, p_promoter: promoterId, p_items: items }, true);
  },
  preview(token: string) { return rpc<SalesLinkPreview>('sales_link_preview', { p_token: token }, false); },
};
