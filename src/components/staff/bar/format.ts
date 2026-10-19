import { time } from '@/lib/domain/money';

/** "hace 3 min", "hace 2 h 10 min": cuánto pasó desde una hora (para pedidos y cajas abiertas). */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `hace ${h} h${m ? ` ${m} min` : ''}`;
}

export const hour = (iso: string) => time(iso);

/** "2× Fernet, 1× Cerveza" */
export const itemsText = (items: { name: string; quantity: number }[]) => items.map((i) => `${i.quantity}× ${i.name}`).join(', ') || 'Sin detalle';

export const METHOD_LABEL: Record<string, string> = { efectivo: 'Efectivo', qr_mp: 'Transferencia' };
