const ars = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

export const money = (n: number) => `${n < 0 ? '−' : ''}$${ars.format(Math.abs(Math.round(n)))}`;
/** Para los ejes de los gráficos: "$12 mil", "$1,2 M". */
export const compactMoney = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `$${(n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e3) return `$${(n / 1e3).toLocaleString('es-AR', { maximumFractionDigits: 0 })} mil`;
  return money(n);
};
export const pct = (part: number, total: number) => (total > 0 ? Math.round((part * 100) / total) : 0);

// Formateadores creados una sola vez (crear uno por fila trababa listas largas: plan 13 · A.8.11).
// Siempre en hora argentina y en 24 h: la fiesta es en Castelar, aunque el celular esté en otra zona.
const dm = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });
const hm = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
const dayMonth = (iso: string) => dm.format(new Date(iso));
export const time = (iso: string) => hm.format(new Date(iso));
export const dateTime = (iso: string) => `${dayMonth(iso)} ${time(iso)}`;
/** Para un campo de día y hora: siempre en hora argentina (sin horario de verano: UTC−3), esté donde esté el celular. */
export const toArInput = (iso?: string | null) => (iso ? new Date(Date.parse(iso) - 3 * 36e5).toISOString().slice(0, 16) : '');
export const fromArInput = (v: string) => (v ? new Date(`${v}:00-03:00`).toISOString() : null);
