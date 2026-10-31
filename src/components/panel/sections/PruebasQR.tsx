import { useCallback, useEffect, useMemo, useState } from 'react';
import { sandbox, type SandboxQr } from '@/lib/data/supabase/sandbox';
import { money, time } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty } from '@/components/ui/primitives';
import { TicketQR } from '@/components/ui/QR';
import { Segmented } from '../Charts';
import { LoadError, SectionSkeleton } from './shared';
import { useLiveRefresh } from '@/lib/realtime/changes';

type Filter = 'todos' | 'con-saldo' | 'sin-saldo' | 'grupo' | 'entraron' | 'raros';
const FILTERS: { id: Filter; label: string; test: (q: SandboxQr) => boolean }[] = [
  { id: 'todos', label: 'Todos', test: () => true },
  { id: 'con-saldo', label: 'Con saldo', test: (q) => (q.balance ?? 0) > 0 },
  { id: 'sin-saldo', label: 'Sin saldo', test: (q) => !q.balance },
  { id: 'grupo', label: 'Grupo o mesa', test: (q) => q.people > 1 },
  { id: 'entraron', label: 'Ya entraron', test: (q) => q.status === 'usada' || q.inside > 0 },
  { id: 'raros', label: 'Bloqueados o anulados', test: (q) => q.blocked || q.status === 'anulada' },
];

/** Qué tendría que pasar al escanearlo, para comparar con lo que dice la puerta. */
function expected(q: SandboxQr) {
  if (q.status === 'anulada') return { tone: 'bad' as const, text: 'Anulada: la puerta la rechaza' };
  if (q.blocked) return { tone: 'bad' as const, text: 'Persona bloqueada: la puerta la marca en rojo' };
  if (q.people > 1 && q.inside >= q.people) return { tone: 'warn' as const, text: 'Ya entró todo el grupo' };
  if (q.status === 'usada' && q.people === 1) return { tone: 'warn' as const, text: `Ya entró${q.usedAt ? ` a las ${time(q.usedAt)}` : ''}: la puerta avisa` };
  if (q.people > 1) return { tone: 'ok' as const, text: `Grupo de ${q.people}${q.inside ? `, ya entraron ${q.inside}` : ''}: la puerta pregunta cuántos pasan` };
  return { tone: 'ok' as const, text: 'Válida: pasa' };
}

/**
 * Todos los QR de la fiesta de prueba, uno por uno y en grande, para escanearlos con otro celular
 * desde la puerta o la barra. Flechas (o ← →) para pasar.
 */
export function QrDeck() {
  const [list, setList] = useState<SandboxQr[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('todos');
  const [i, setI] = useState(0);
  const load = useCallback(async () => {
    const r = await sandbox.qrList();
    if (r.ok) { setList(r.value); setError(null); } else setError(r.error);
  }, []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(['tickets', 'qr_scans', 'wallets', 'blacklist'], () => { void load(); }, 30_000);
  const shown = useMemo(() => (list ?? []).filter(FILTERS.find((f) => f.id === filter)!.test), [list, filter]);
  const n = shown.length;
  const at = n ? Math.min(i, n - 1) : 0;
  const q = shown[at];
  const go = (d: number) => setI((x) => (n ? (Math.min(x, n - 1) + d + n) % n : 0));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, select, textarea, [role="radiogroup"], [role="group"], [role="dialog"]')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (error && !list) return <LoadError message={error} retry={load} />;
  if (!list) return <SectionSkeleton />;
  const exp = q && expected(q);
  return (
    <Card>
      <CardTitle right={<Button size="sm" variant="ghost" onClick={load}>Actualizar</Button>}>QR para escanear</CardTitle>
      <Segmented label="Qué QR mostrar" value={filter} onChange={(v) => { setFilter(v); setI(0); }} options={FILTERS.map((f) => ({ id: f.id, label: f.label }))} />
      {q ? (
        <div className="mt-5 flex flex-col items-center gap-4">
          <p className="num text-sm text-muted" aria-live="polite">{at + 1} de {n}</p>
          <TicketQR key={q.id} ticketId={q.id} secret={q.key} size={300} />
          <div className="w-full max-w-sm text-center">
            <p className="text-lg font-semibold">{q.name || 'Sin nombre'}</p>
            <p className="mt-1 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
              <span>{q.type}</span>
              {q.people > 1 && <Badge tone="vio">{q.people} personas</Badge>}
              <span className="num">DNI {q.dni}</span>
            </p>
            <p className="mt-1 text-sm text-muted">{q.balance ? <>Saldo en la barra: <b className="num text-ink">{money(q.balance)}</b></> : 'Sin saldo para la barra'}</p>
            {exp && <p className={`mt-3 text-sm font-semibold ${exp.tone === 'bad' ? 'text-bad-ink' : exp.tone === 'warn' ? 'text-warn-ink' : 'text-ok-ink'}`}>{exp.text}</p>}
          </div>
          <div className="flex w-full max-w-sm gap-3">
            <Button className="flex-1" onClick={() => go(-1)} aria-label="QR anterior">← Anterior</Button>
            <Button className="flex-1" variant="primary" onClick={() => go(1)} aria-label="QR siguiente">Siguiente →</Button>
          </div>
        </div>
      ) : <Empty>No hay QR con ese filtro.</Empty>}
      <p className="mt-4 text-xs text-faint">Mostrá este QR en la compu y escanealo con otro celular desde la puerta (/staff/puerta) o la barra (/staff/barra), con un usuario de prueba de puerta o barra. Con el teclado: ← →. Abajo de cada QR dice qué tendría que pasar.</p>
    </Card>
  );
}
