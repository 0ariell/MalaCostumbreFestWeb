const ars = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

export const money = (n: number) => `${n < 0 ? '−' : ''}$${ars.format(Math.abs(Math.round(n)))}`;
export const int = (n: number) => ars.format(Math.round(n));
export const pct = (part: number, total: number) => (total > 0 ? Math.round((part * 100) / total) : 0);

export const dayMonth = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
export const dateTime = (iso: string) => `${dayMonth(iso)} ${time(iso)}`;
