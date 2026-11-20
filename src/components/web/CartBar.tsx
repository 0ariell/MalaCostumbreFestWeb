import { useEffect } from 'react';
import { money } from '@/lib/domain/money';
import type { useTickets } from './useTickets';
import { Icon } from '@/components/ui/Icon';

/**
 * Barra de pago: aparece apenas hay algo elegido y queda fija abajo en toda la portada.
 * Una sola acción: pagar. El total incluye el cargo de servicio si lo hay.
 */
export function CartBar({ tk }: { tk: ReturnType<typeof useTickets> }) {
  const { count, total, closed } = tk;
  useEffect(() => {
    // Los avisos flotantes se corren arriba de la barra mientras está.
    document.documentElement.classList.toggle('has-bottom-nav', count > 0);
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, [count]);
  if (!count) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(10px+env(safe-area-inset-bottom,0px))] lg:pb-5">
      <div className="web-dock pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-4 py-2.5 pr-2.5 pl-5 lg:max-w-3xl">
        <p className="min-w-0">
          <span className="num block text-[22px] leading-tight font-extrabold [font-stretch:108%]">{total ? money(total) : 'Gratis'}</span>
          <span className="block text-[14px] text-muted">{count} {count === 1 ? 'elegida' : 'elegidas'}{tk.promoterName ? `, de parte de ${tk.promoterName.split(' ')[0]}` : ''}</span>
        </p>
        <a href="/checkout" aria-disabled={closed || undefined} onClick={(e) => { if (closed) e.preventDefault(); }}
          className="inline-flex h-14 shrink-0 items-center gap-2 rounded-full bg-white px-7 text-[17px] font-bold text-black transition-colors hover:bg-chrome aria-disabled:bg-transparent aria-disabled:text-muted aria-disabled:ring-1 aria-disabled:ring-line-strong">
          {closed ? 'Venta cerrada' : 'Pagar'} <Icon name="chevron" size={18} />
        </a>
      </div>
    </div>
  );
}
