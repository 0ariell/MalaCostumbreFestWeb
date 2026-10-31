import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { bar } from '@/lib/door/bar';
import { dateTime, money } from '@/lib/domain/money';
import { Card, CardTitle, ListRow, Stat, StatGrid } from '@/components/ui/primitives';
import { useLiveRefresh } from '@/lib/realtime/changes';

/** Resumen de la barra (plan 14 · §8.3): cuánto se vendió, cómo se pagó, por barra y lo más vendido. */
export function BarSummary() {
  const [s, setS] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);
  const load = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      const r = await bar.summary();
      if (!mounted.current) return;
      if (r.ok && r.value && typeof r.value.total === 'number') {
        setS(r.value); setError(''); setUpdatedAt(new Date().toISOString());
      } else setError(r.ok ? 'No pudimos leer el resumen de la barra.' : r.error);
    } catch {
      if (mounted.current) setError('Revisá tu conexión y volvé a intentar.');
    } finally { pending.current = false; }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; };
  }, [load]);
  useLiveRefresh(['bar_sales', 'bar_shifts', 'bar_closings', 'bar_withdrawals', 'wallet_txns'], () => { void load(); }, 30_000);
  if (error && !s) return <ErrorState className="mb-6" title="No pudimos cargar el resumen de la barra." message={error} retry={load} />;
  if (!s) return <SkeletonGroup label="Cargando resumen de la barra" className="mb-6"><Skeleton className="h-24" /></SkeletonGroup>;
  return (
    <div className="mb-6 flex flex-col gap-4">
      {error && <ErrorState title="El resumen de la barra no está actualizado." message={error} retry={load} />}
      <p className="text-sm text-muted">Última actualización: {dateTime(updatedAt)}{error ? ' · Estos importes pueden haber cambiado.' : ' · Se actualiza cada 30 segundos.'}</p>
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
          {!s.products?.length && <p className="text-sm text-muted">Los productos aparecen con la primera venta.</p>}
          {(s.products ?? []).slice(0, 10).map((p: any, i: number) => (
            <ListRow key={p.product_id}><span>{i + 1}. {p.name}</span><span className="num text-sm">{p.units} · {money(p.amount)}</span></ListRow>
          ))}
        </Card>
      </div>
    </div>
  );
}
