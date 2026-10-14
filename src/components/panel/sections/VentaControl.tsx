import { useEffect, useState } from 'react';
import { useDB, useSession } from '@/lib/data';
import { sales } from '@/lib/data/supabase/sales';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';

/**
 * Plan 14 · N1.1: abrir, cerrar o programar la venta con un botón (solo dueños).
 * Con la venta cerrada la web muestra las entradas pero no deja comprar.
 */
export function SaleControl() {
  const db = useDB();
  const { can } = useSession();
  const [busy, setBusy] = useState(false);
  const [when, setWhen] = useState('');
  if (!can('config.edit')) return null;
  const open = db.event.status === 'en_venta';
  const opensAt = db.settings.saleOpensAt ? new Date(db.settings.saleOpensAt) : null;

  async function run(status: 'en_venta' | 'pausada' | 'programada') {
    const text = status === 'en_venta' ? '¿Abrir la venta ahora? La gente va a poder comprar desde la web.'
      : status === 'pausada' ? '¿Cerrar la venta? Nadie va a poder comprar hasta que la abras de nuevo (las compras hechas siguen válidas).'
      : `¿Programar la apertura para el ${new Date(when).toLocaleString('es-AR')}?`;
    if (!confirm(text)) return;
    setBusy(true);
    const r = await sales.setSaleStatus(status, status === 'programada' ? new Date(when).toISOString() : undefined);
    setBusy(false);
    report(r, status === 'en_venta' ? 'Venta abierta.' : status === 'pausada' ? 'Venta cerrada.' : 'Apertura programada.');
  }

  return (
    <Card className={open ? 'border-ok/40' : 'border-warn/50'}>
      <CardTitle right={<Badge tone={open ? 'ok' : 'warn'}>{open ? 'Venta abierta' : opensAt ? 'Programada' : 'Venta cerrada'}</Badge>}>Venta de entradas</CardTitle>
      <p className="text-[15px] text-muted">
        {open ? 'La gente puede comprar en la web ahora.'
          : opensAt ? `Abre sola el ${opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`
          : 'Nadie puede comprar. Las entradas se ven, pero el botón de compra está apagado.'}
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        {open
          ? <Button variant="danger" size="lg" loading={busy} onClick={() => run('pausada')}>Cerrar venta</Button>
          : <Button variant="primary" size="lg" loading={busy} onClick={() => run('en_venta')}>Abrir venta ahora</Button>}
        {!open && (
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-2 text-[15px] text-muted hover:text-ink">Programar apertura…</summary>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm">Día y hora<input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
              <Button loading={busy} disabled={!when} onClick={() => run('programada')}>Programar</Button>
            </div>
          </details>
        )}
      </div>
    </Card>
  );
}

/** Contador "¿cornudo o infiel?" (plan 14 · §5): el mismo que ve la web. */
export function VibeStats() {
  const [v, setV] = useState<{ cornudo: number; infiel: number } | null>(null);
  useEffect(() => { void sales.vibeCounts().then((r) => { if (r.ok) setV(r.value); }); }, []);
  if (!v) return null;
  const total = v.cornudo + v.infiel;
  return (
    <Card>
      <CardTitle right={<a href="/cornudos" target="_blank" className="text-sm text-muted underline">Ver en la web</a>}>¿Cornudos o infieles?</CardTitle>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="num text-3xl font-bold">🦌 {v.cornudo}</p><p className="text-sm text-muted">cornudos{total ? ` · ${Math.round((v.cornudo * 100) / total)}%` : ''}</p></div>
        <div><p className="num text-3xl font-bold">😈 {v.infiel}</p><p className="text-sm text-muted">infieles{total ? ` · ${Math.round((v.infiel * 100) / total)}%` : ''}</p></div>
      </div>
    </Card>
  );
}
