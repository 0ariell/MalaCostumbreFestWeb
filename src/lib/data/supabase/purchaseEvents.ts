import { supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';

export interface PurchaseEvent {
  id: string;
  name: string;
  venue: string;
  starts_at: string;
  ends_at: string | null;
}

export async function purchaseEvents(signal: AbortSignal): Promise<PurchaseEvent[]> {
  const token = await auth.accessToken();
  if (!token) throw new Error('Sesión vencida');
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/my_purchase_events`, {
    headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` },
    signal,
  });
  if (!response.ok) throw new Error('No se pudo cargar el historial');
  const events = await response.json();
  if (!Array.isArray(events)) throw new Error('Respuesta inválida');
  return events;
}
