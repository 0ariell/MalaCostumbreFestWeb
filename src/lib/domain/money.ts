const ars = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

export const money = (n: number) => `${n < 0 ? '−' : ''}$${ars.format(Math.abs(Math.round(n)))}`;
export const int = (n: number) => ars.format(Math.round(n));
export const pct = (part: number, total: number) => (total > 0 ? Math.round((part * 100) / total) : 0);

// Formateadores creados una sola vez (crear uno por fila trababa listas largas: plan 13 · A.8.11).
const dm = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit' });
const hm = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' });
export const dayMonth = (iso: string) => dm.format(new Date(iso));
export const time = (iso: string) => hm.format(new Date(iso));
export const dateTime = (iso: string) => `${dayMonth(iso)} ${time(iso)}`;
