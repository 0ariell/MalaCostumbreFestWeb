import { useCallback, useEffect, useState } from 'react';
import { barMargin } from '@/lib/data/supabase/barMargin';
import { marginPct, profit, type BarMargin } from '@/lib/domain/barMargin';
import { money } from '@/lib/domain/money';
import { ErrorState } from '@/components/ui/DataState';
import { EmptyState, ListBox, SectionLabel, Stat, StatGrid, TableWrap } from '@/components/ui/primitives';
import { SectionSkeleton } from './shared';

const signed = (n: number) => (n < 0 ? money(n) : `+${money(n)}`);

/**
 * Bebidas cerradas (botellas, combos de botella, cervezas): lo que cobramos, lo que nos salió y lo que ganamos.
 * Total de la noche, por producto y por caja. Los tragos no entran: no tienen costo cargado.
 */
export function BarMarginSection({ refresh }: { refresh: number }) {
  const [m, setM] = useState<BarMargin | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const r = await barMargin.summary();
    if (r.ok) { setM(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { void load(); }, [load, refresh]);

  const gain = m ? profit(m) : 0;
  return (
    <section aria-labelledby="control-margin" className="mt-8">
      <SectionLabel id="control-margin">Bebidas cerradas: cuánto ganamos</SectionLabel>
      {!m && error ? <ErrorState title="No pudimos calcular la ganancia." message={error} retry={() => void load()} /> : !m ? <SectionSkeleton /> : m.products.length === 0 ? (
        <EmptyState title={m.units === 0 && m.missingCost.length === 0 ? 'Todavía no hay costos cargados' : 'Todavía no se vendieron bebidas con costo'}
          action={<a href="/panel/barra" className="font-semibold text-chrome underline underline-offset-4">Cargar cuánto nos sale cada bebida</a>}>
          En Barra: carta y ventas, completá "Nos sale" en las botellas, combos y cervezas. Los tragos se dejan vacíos.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          <StatGrid>
            <Stat label="Cobramos" value={money(m.cobrado)} sub={`${m.units} ${m.units === 1 ? 'bebida cerrada' : 'bebidas cerradas'}`} />
            <Stat label="Nos salió" value={money(m.costo)} sub="Lo que pagamos por lo vendido" />
            <Stat label="Ganancia" value={signed(gain)} tone={gain < 0 ? 'warn' : 'ok'} sub={m.cobrado ? `${marginPct(m)}% de lo cobrado` : undefined} />
          </StatGrid>
          <ListBox className="!px-0 max-sm:hidden sm:!px-0">
            <TableWrap>
              <thead><tr><th>Producto</th><th className="text-right">Vendidas</th><th className="text-right">Cobramos</th><th className="text-right">Nos salió</th><th className="text-right">Ganancia</th></tr></thead>
              <tbody>
                {m.products.map((p) => (
                  <tr key={p.id}>
                    <td className="font-medium">{p.name}<span className="block text-[13px] font-normal text-muted">nos sale {money(p.unitCost)} c/u</span></td>
                    <td className="num text-right">{p.sold}</td>
                    <td className="num text-right">{money(p.cobrado)}</td>
                    <td className="num text-right">{money(p.costo)}</td>
                    <td className={`num text-right font-semibold ${profit(p) < 0 ? 'text-bad-ink' : 'text-ok-ink'}`}>{signed(profit(p))}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </ListBox>
          {/* En el celular, una fila por producto (la tabla no entra a lo ancho). */}
          <ListBox className="sm:hidden">
            {m.products.map((p) => (
              <div key={p.id} className="flex items-start justify-between gap-3 border-b border-line py-3 last:border-b-0">
                <span className="min-w-0"><b className="block font-semibold">{p.name}</b><span className="block text-[13px] text-muted">{p.sold} vendidas · cobramos {money(p.cobrado)} · nos salió {money(p.costo)}</span></span>
                <span className={`num shrink-0 font-semibold ${profit(p) < 0 ? 'text-bad-ink' : 'text-ok-ink'}`}>{signed(profit(p))}</span>
              </div>
            ))}
          </ListBox>
          {m.shifts.length > 1 && (
            <ListBox className="!px-0 sm:!px-0">
              <TableWrap>
                <thead><tr><th>Caja</th><th className="text-right">Cobramos</th><th className="text-right">Nos salió</th><th className="text-right">Ganancia</th></tr></thead>
                <tbody>
                  {m.shifts.map((s) => (
                    <tr key={`${s.bar}-${s.staff}`}>
                      <td className="font-medium">{s.bar}<span className="block text-[13px] font-normal text-muted">{s.staff}</span></td>
                      <td className="num text-right">{money(s.cobrado)}</td>
                      <td className="num text-right">{money(s.costo)}</td>
                      <td className={`num text-right font-semibold ${profit(s) < 0 ? 'text-bad-ink' : 'text-ok-ink'}`}>{signed(profit(s))}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </ListBox>
          )}
          <p className="text-[13px] text-muted">"Cobramos" ya descuenta los beneficios usados en esa venta. Las ventas anuladas no cuentan.</p>
        </div>
      )}
      {m && m.missingCost.length > 0 && (
        <p className="mt-3 rounded-[var(--radius-ctl)] bg-warn/14 px-3 py-2 text-[14px] text-warn-ink">
          Se cuentan en el inventario pero no tienen costo: <b>{m.missingCost.join(', ')}</b>. <a href="/panel/barra" className="font-semibold underline underline-offset-4">Cargalo en la carta</a>.
        </p>
      )}
    </section>
  );
}
