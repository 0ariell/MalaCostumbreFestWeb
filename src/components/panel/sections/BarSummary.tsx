import { useCallback, useEffect, useState } from 'react';
import { ErrorState } from '@/components/ui/DataState';
import { bar } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';
import { Card, CardTitle, ListRow, Stat, StatGrid } from '@/components/ui/primitives';

/** Resumen de la barra (plan 14 · §8.3): cuánto se vendió, cómo se pagó, por barra y lo más vendido. */
export function BarSummary() {
  const [s, setS] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => void bar.summary().then((r) => { if (r.ok) { setS(r.value); setError(''); } else setError(r.error); }), []);
  useEffect(() => {
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);
  if (error && !s) return <ErrorState className="mb-6" title="No pudimos cargar el resumen de la barra." message={error} retry={load} />;
  if (!s) return null;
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
          <CardTitle right={<a href="/panel/control-barra">Abrir</a>}>Cajas y cierres</CardTitle>
          <p className="text-[15px] text-muted">Cada barman tiene su caja: ahí ves lo que cobró, lo que deshizo y si la plata cerró.</p>
          <a href="/panel/control-barra" className="mt-3 inline-flex min-h-11 items-center font-semibold text-chrome underline underline-offset-4">Ir a Control de barra</a>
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
