import { useEffect, useState } from 'react';
import { bar } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';
import { Card, CardTitle, ListRow, Stat, StatGrid } from '@/components/ui/primitives';

/** Resumen de la barra (plan 14 · §8.3): cuánto se vendió, cómo se pagó, por barra y lo más vendido. */
export function BarSummary() {
  const [s, setS] = useState<Record<string, any> | null>(null);
  useEffect(() => {
    const load = () => void bar.summary().then((r) => { if (r.ok) setS(r.value); });
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, []);
  if (!s || !s.sales) return null;
  return (
    <div className="mb-6 flex flex-col gap-4">
      <StatGrid>
        <Stat label="Vendido en barra" value={money(s.total)} sub={`${s.sales} ventas`} />
        <Stat label="Efectivo" value={money(s.cash)} />
        <Stat label="Transferencia" value={money(s.digital)} />
        <Stat label="Con saldo y beneficios" value={money(s.wallet + s.discount)} sub={`Saldo ${money(s.wallet)} · beneficios ${money(s.discount)}`} />
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>Por barra y cierre de caja</CardTitle>
          {(s.stations as any[]).map((st) => (
            <ListRow key={st.station}>
              <span className="min-w-0"><b>{st.station}</b> <span className="text-xs text-muted">· {st.sales} ventas · {money(st.total)}</span></span>
              <span className="num text-right text-sm">
                Efectivo {money(st.cash)}
                {st.closed_cash !== null && st.closed_cash !== undefined
                  ? <span className={`block text-xs ${st.closed_cash - st.cash === 0 ? 'text-ok-ink' : 'text-bad-ink'}`}>Contado {money(st.closed_cash)} ({st.closed_cash - st.cash >= 0 ? '+' : ''}{money(st.closed_cash - st.cash)})</span>
                  : <span className="block text-xs text-faint">Sin cierre</span>}
              </span>
            </ListRow>
          ))}
        </Card>
        <Card>
          <CardTitle>Lo más vendido</CardTitle>
          {(s.products as any[]).slice(0, 10).map((p, i) => (
            <ListRow key={p.product_id}><span>{i + 1}. {p.name}</span><span className="num text-sm">{p.units} · {money(p.amount)}</span></ListRow>
          ))}
        </Card>
      </div>
    </div>
  );
}
