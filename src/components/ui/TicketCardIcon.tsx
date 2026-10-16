export const TICKET_CARD_ICONS = [
  { value: 'fuel', label: 'Bidón', src: '/icons/vip/fuel.png' },
  { value: 'disco', label: 'Bola disco', src: '/icons/vip/disco.png' },
  { value: 'crown', label: 'Corona', src: '/icons/vip/crown.png' },
  { value: 'broken-heart', label: 'Corazón roto', src: '/icons/vip/broken-heart.png' },
  { value: 'replay', label: 'Replay', src: '/icons/vip/replay.png' },
  { value: 'flame', label: 'Fuego', src: '/icons/vip/flame.png' },
  { value: 'lightning', label: 'Rayo', src: '/icons/vip/lightning.png' },
  { value: 'star', label: 'Estrella', src: '/icons/vip/star.png' },
  { value: 'bomb', label: 'Bomba', src: '/icons/vip/bomb.png' },
  { value: 'speaker', label: 'Parlante', src: '/icons/vip/speaker.png' },
] as const;

export type TicketCardIconName = (typeof TICKET_CARD_ICONS)[number]['value'];

export function ticketCardIcon(value?: string | null) {
  return TICKET_CARD_ICONS.find((icon) => icon.value === value);
}

export function TicketCardIcon({ name, size = 'md', className = '' }: { name?: string | null; size?: 'sm' | 'md'; className?: string }) {
  const icon = ticketCardIcon(name);
  if (!icon) return null;
  const pixels = size === 'sm' ? 36 : 48;
  return (
    <img
      src={icon.src}
      alt=""
      aria-hidden="true"
      width="256"
      height="256"
      decoding="async"
      draggable={false}
      style={{ width: pixels, height: pixels, minWidth: pixels, maxWidth: pixels }}
      className={`ticket-card-icon pointer-events-none shrink-0 object-contain ${className}`}
    />
  );
}
