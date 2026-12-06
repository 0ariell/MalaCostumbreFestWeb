import { useConfirm } from '@/components/ui/useConfirm';
import { useEffect, useState } from 'react';
import { useSession } from '@/lib/data';
import { asDB, useRefs } from '@/lib/data/refs';
import { invalidate } from '@/lib/data/query';
import { sales } from '@/lib/data/supabase/sales';
import { Button } from '@/components/ui/Button';
import { report } from '@/components/ui/toast';
import { Switch } from '@/components/ui/primitives';
import { readinessOf } from './Estado';
import { STATUS } from '@/lib/domain/status';

/**
 * Plan 14 · N1.1: abrir, cerrar o programar la venta (solo dueños). Abierta/cerrada es un interruptor que no se mueve
 * hasta confirmar; una fecha en borrador o programada muestra su estado y los botones para abrir o programar.
 * Con la venta cerrada la web muestra las entradas pero no deja comprar.
 */
export function SaleControl() {
  const { confirm, dialog } = useConfirm();
  const refs = useRefs();
  const { can } = useSession();
  const [busy, setBusy] = useState(false);
  const [when, setWhen] = useState('');
  if (!can('config.edit') || !refs.data) return null;
  const db = refs.data;
  const ready = readinessOf(asDB(db));
  if (db.event.status === 'finalizado') return <p className="rounded-[var(--radius-box)] border border-line px-5 py-4 text-[16px] text-muted">El evento está finalizado: la venta quedó cerrada y no se puede reabrir.</p>;
  const open = db.event.status === 'en_venta';
  const opensAt = db.settings.saleOpensAt ? new Date(db.settings.saleOpensAt) : null;

  async function run(status: 'en_venta' | 'pausada' | 'programada') {
    const text = status === 'en_venta' ? 'La gente va a poder comprar desde la web.'
      : status === 'pausada' ? 'Nadie va a poder comprar hasta que la abras de nuevo. Las compras ya hechas siguen válidas.'
      : `La venta se abre sola el ${new Date(when).toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' })} hs.`;
    // Abrir (o programar) con la puesta en marcha sin terminar: se avisa qué falta y hay que confirmarlo a propósito.
    // Solo los pasos de esta fecha; lo de fuera del panel (Mercado Pago, mails, legal) es de toda la web.
    const missing = status === 'pausada' ? [] : ready.items.filter((i) => i.required && i.id !== 'publicar' && i.state === 'todo');
    if (missing.length) {
      if (!(await confirm({
        title: '¿Estás seguro? La puesta en marcha no está terminada',
        text: <>
          <p>Faltan estos pasos:</p>
          <ul className="my-2 flex list-disc flex-col gap-1 pl-5 text-ink">{missing.map((i) => <li key={i.id}><b className="font-semibold">{i.title}</b>{i.detail ? `: ${i.detail}` : ''}</li>)}</ul>
          <p>{text}</p>
        </>,
        ok: status === 'en_venta' ? 'Abrir igual' : 'Programar igual', danger: true,
      }))) return;
    } else {
      const okLabel = status === 'en_venta' ? 'Abrir la venta' : status === 'pausada' ? 'Cerrar la venta' : 'Programar';
      const title = status === 'en_venta' ? '¿Abrir la venta?' : status === 'pausada' ? '¿Cerrar la venta?' : '¿Programar la apertura?';
      if (!(await confirm({ title, text, ok: okLabel, danger: status === 'pausada' }))) return;
    }
    setBusy(true);
    const r = await sales.setSaleStatus(status, status === 'programada' ? new Date(when).toISOString() : undefined);
    setBusy(false);
    if (r.ok) void invalidate('refs');
    report(r, status === 'en_venta' ? 'Venta abierta.' : status === 'pausada' ? 'Venta cerrada.' : 'Apertura programada.');
  }

  const draft = db.event.status === 'borrador';
  // Sí/no solo entre abierta y cerrada; borrador y programada no son un interruptor.
  const switchable = open || (db.event.status === 'pausada' && !opensAt);
  const label = open ? STATUS.en_venta.label : opensAt ? STATUS.proxima.label : draft ? STATUS.borrador.label : STATUS.cerrada.label;
  return (
    <section aria-label="Venta de entradas" className={`panel-sale-control flex flex-col gap-3 rounded-[var(--radius-box)] border bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${open ? 'border-line' : 'border-warn/50'}`}>
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-semibold"><span aria-hidden className={`size-2.5 rounded-full ring-4 ${open ? 'bg-ok ring-ok/20' : 'bg-warn ring-warn/20'}`} />{label}</p>
        <p className="mt-0.5 text-sm text-muted break-words">
          {open ? 'La gente puede comprar en la web ahora.'
            : opensAt ? `Abre sola el ${opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' })} hs.`
            : draft ? 'Esta fecha todavía no está a la venta. Completá la puesta en marcha y abrí la venta.'
            : 'Las entradas se ven en la web, pero nadie puede comprar.'}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!open && (
          <details className="group order-2 sm:order-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-2 text-sm text-muted underline underline-offset-4 hover:text-ink">Programar…</summary>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm">Día y hora<input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
              <Button loading={busy} disabled={!when} onClick={() => run('programada')}>Programar</Button>
            </div>
          </details>
        )}
        {switchable
          ? <span className="order-1 sm:order-2"><Switch checked={open} busy={busy} onChange={(v) => run(v ? 'en_venta' : 'pausada')} label="Venta abierta" on="Abierta" off="Cerrada" /></span>
          : <Button variant="primary" className="order-1 sm:order-2" loading={busy} onClick={() => run('en_venta')}>Abrir venta ahora</Button>}
      </div>
      {dialog}
    </section>
  );
}

/** Contador "¿cornudo o infiel?" (plan 14 · §5): el mismo que ve la web. */
export function VibeStats() {
  const [v, setV] = useState<{ cornudo: number; infiel: number } | null>(null);
  useEffect(() => { void sales.vibeCounts().then((r) => { if (r.ok) setV(r.value); }); }, []);
  if (!v) return null;
  const total = v.cornudo + v.infiel;
  return (
    <section aria-labelledby="vibe" className="panel-vibe">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 id="vibe" className="text-[13px] font-semibold tracking-wide text-muted uppercase">¿Cornudos o infieles?</h2>
        <a href="/cornudos" target="_blank" className="inline-flex min-h-9 items-center text-sm text-muted underline underline-offset-4 hover:text-ink">Ver en la web</a>
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-box)] border border-line bg-line">
        <div className="bg-surface p-4"><p className="num text-3xl font-bold [font-stretch:110%]">{v.cornudo}</p><p className="text-sm text-muted">cornudos{total ? ` · ${Math.round((v.cornudo * 100) / total)}%` : ''}</p></div>
        <div className="bg-surface p-4"><p className="num text-3xl font-bold [font-stretch:110%]">{v.infiel}</p><p className="text-sm text-muted">infieles{total ? ` · ${Math.round((v.infiel * 100) / total)}%` : ''}</p></div>
      </div>
    </section>
  );
}
