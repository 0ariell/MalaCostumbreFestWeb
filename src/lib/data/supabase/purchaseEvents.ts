import { rpc } from '@/lib/data/client';

export interface PurchaseEvent {
  id: string;
  name: string;
  venue: string;
  starts_at: string;
  ends_at: string | null;
}

export async function purchaseEvents(signal: AbortSignal): Promise<PurchaseEvent[]> {
  const r = await rpc<PurchaseEvent[]>('my_purchase_events', {}, { signal });
  if (!r.ok) throw new Error(r.code === 'PGRST301' ? 'Sesión vencida' : 'No se pudo cargar el historial');
  if (!Array.isArray(r.value)) throw new Error('Respuesta inválida');
  return r.value;
}
