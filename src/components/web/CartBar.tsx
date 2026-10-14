import { useEffect } from 'react';
import { money } from '@/lib/domain/money';
import type { useTickets } from './useTickets';
import { Icon } from '@/components/ui/Icon';

type Tk = ReturnType<typeof useTickets>;

/** Total + Pagar. El total incluye el cargo de servicio si lo hay. */
function PayRow({ tk }: { tk: Tk }) {
  const { count, total, closed } = tk;
  return (
    <div className="flex items-center justify-between gap-4">
      <p className="min-w-0">
        <span className="num block text-[22px] leading-tight font-extrabold [font-stretch:108%]">{total ? money(total) : 'Gratis'}</span>
        <span className="block text-[14px] text-muted">{count} {count === 1 ? 'elegida' : 'elegidas'}{tk.promoterName ? `, de parte de ${tk.promoterName.split(' ')[0]}` : ''}</span>
      </p>
      <a href="/checkout" aria-disabled={closed || undefined} onClick={(e) => { if (closed) e.preventDefault(); }}
        className="inline-flex h-14 shrink-0 items-center gap-2 rounded-full bg-white px-7 text-[17px] font-bold text-black transition-colors hover:bg-chrome aria-disabled:bg-transparent aria-disabled:text-muted aria-disabled:ring-1 aria-disabled:ring-line-strong">
        {closed ? 'Venta cerrada' : 'Pagar'} <Icon name="chevron" size={18} />
      </a>
    </div>
  );
}

/**
 * Celular: barra fija abajo, aparece apenas hay algo elegido. Una sola acción: pagar.
 * En la compu no existe: el total vive al pie del panel de entradas (PanelPay) y no tapa nada.
 */
export function CartBar({ tk }: { tk: Tk }) {
  const { count } = tk;
  useEffect(() => {
    // Los avisos flotantes se corren arriba de la barra mientras está (solo celular).
    const mobile = window.matchMedia('(max-width: 1023px)').matches;
    document.documentElement.classList.toggle('has-bottom-nav', mobile && count > 0);
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, [count]);
  if (!count) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-black/90 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] backdrop-blur-md lg:hidden">
      <div className="mx-auto max-w-md"><PayRow tk={tk} /></div>
    </div>
  );
}

/** Compu: total y Pagar al pie del panel de entradas, siempre en el mismo lugar. */
export function PanelPay({ tk }: { tk: Tk }) {
  return (
    <div className="mt-auto border-t border-line pt-5">
      {tk.count ? <PayRow tk={tk} /> : <p className="text-[15px] text-muted">Elegí tus entradas y pagás acá. El total incluye el cargo de servicio.</p>}
    </div>
  );
}
