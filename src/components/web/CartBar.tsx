import { useEffect } from 'react';
import { money } from '@/lib/domain/money';
import type { useTickets } from './useTickets';
import { Icon } from '@/components/ui/Icon';
import { Pill, PillLink } from './ui';
import { prefetchPage } from '@/lib/prefetchPage';

/**
 * Barra de pago: aparece apenas hay algo elegido y queda fija abajo en toda la portada.
 * Una sola acción: pagar. El total incluye el cargo de servicio si lo hay.
 */
export function CartBar({ tk }: { tk: ReturnType<typeof useTickets> }) {
  const { count, total, from, closed, full } = tk;
  useEffect(() => {
    // Los avisos flotantes se corren arriba de la barra mientras está.
    document.documentElement.classList.toggle('has-bottom-nav', count > 0);
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, [count]);
  const href = `/checkout?fecha=${encodeURIComponent(tk.db.event.id)}`;
  // F4.5: con algo elegido, lo más probable es pagar: se baja el checkout de antemano (en un momento libre).
  useEffect(() => {
    if (!count || closed) return;
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    idle(() => prefetchPage(href));
  }, [count > 0, closed, href]);
  if (!count) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(10px+env(safe-area-inset-bottom,0px))] lg:pb-5">
      <div className="web-dock pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-4 py-2.5 pr-2.5 pl-5 lg:max-w-3xl">
        <p className="min-w-0">
          <span className="num block text-[22px] leading-tight font-extrabold [font-stretch:108%]">{from && <span className="text-[14px] font-semibold text-muted">Desde </span>}{total ? money(total) : 'Gratis'}</span>
          <span className="block text-[14px] text-muted">{count} {tk.lines.some((l) => l.q > 0 && l.t.sector === 'extra') ? 'en tu compra' : count === 1 ? 'elegida' : 'elegidas'}{tk.promoterName ? `, de parte de ${tk.promoterName.split(' ')[0]}` : ''}</span>
          {full && <span role="status" className="block text-[13px] leading-snug text-white/85">{full.taken > full.stock ? `Quedan ${full.stock} de ${full.name} y llevás ${full.taken}: bajá la cantidad.` : `Ya llevás todo lo que queda de ${full.name}.`}</span>}
        </p>
        {closed ? <Pill disabled>Venta cerrada</Pill> : <PillLink href={href} onPointerDown={() => prefetchPage(href)}>Pagar <Icon name="chevron" size={18} /></PillLink>}
      </div>
    </div>
  );
}
