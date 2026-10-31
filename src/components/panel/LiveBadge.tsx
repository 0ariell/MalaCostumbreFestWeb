import { useLiveStatus } from '@/lib/realtime/changes';

/**
 * "En vivo": el panel recibe cada cambio al instante. Si se corta la señal lo dice, y mientras tanto
 * cada pantalla sigue actualizándose sola cada pocos segundos (por eso no es un error).
 */
export function LiveBadge({ compact }: { compact?: boolean }) {
  const status = useLiveStatus();
  if (status === 'apagado' || status === 'sin_permiso') return null;
  const live = status === 'conectado';
  const text = live ? 'En vivo' : status === 'conectando' ? 'Conectando…' : 'Reconectando…';
  return (
    <span role="status" title={live ? 'Los cambios aparecen al instante' : 'Sin conexión en vivo: se actualiza cada pocos segundos'}
      className={`inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium ${live ? 'text-ok-ink' : 'text-muted'}`}>
      <span aria-hidden className={`size-2 rounded-full ${live ? 'live-dot bg-ok' : 'bg-warn'}`} />
      <span className={compact ? 'sr-only' : undefined}>{text}</span>
    </span>
  );
}
