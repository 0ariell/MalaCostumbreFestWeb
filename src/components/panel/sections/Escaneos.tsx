import { useCallback, useEffect, useRef, useState } from 'react';
import { scans, type ScanFilters } from '@/lib/data/supabase/scans';
import { dateTime, money } from '@/lib/domain/money';
import { ACTION_LABEL, resultText, topReasons, type Scan, type ScanPlace, type ScanTotals } from '@/lib/domain/scans';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Badge, EmptyState, Field, ListBox, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { PageHeader, SectionSkeleton } from './shared';

const PERIODS = [
  { id: '6h', label: 'Últimas 6 horas', ms: 6 * 36e5 },
  { id: '24h', label: 'Últimas 24 horas', ms: 864e5 },
  { id: '7d', label: 'Últimos 7 días', ms: 7 * 864e5 },
  { id: 'todo', label: 'Todo', ms: 0 },
] as const;
const PLACES: { id: ScanPlace | ''; label: string }[] = [{ id: '', label: 'Todos' }, { id: 'puerta', label: 'Puerta' }, { id: 'barra', label: 'Barra' }];
const PAGE = 100;

const time = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * Escaneos de QR (dueños): cada QR que se leyó en la puerta o en la barra, si pasó o no y por qué,
 * de quién es, cuánto saldo tenía y quién lo escaneó. Sirve para responder "¿este entró?" y para ver QR truchos.
 */
export default function Escaneos() {
  const [place, setPlace] = useState<ScanPlace | ''>('');
  const [result, setResult] = useState<'' | 'validos' | 'invalidos'>('');
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('24h');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [ticket, setTicket] = useState<{ id: string; name: string } | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [rows, setRows] = useState<Scan[] | null>(null);
  const [totals, setTotals] = useState<ScanTotals | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => { const id = setTimeout(() => setQuery(q), 300); return () => clearTimeout(id); }, [q]);
  useEffect(() => { setLimit(PAGE); setOpenId(null); }, [place, result, period, query, ticket]);

  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    const span = PERIODS.find((x) => x.id === period)!.ms;
    const f: ScanFilters = { place: place || null, result: result || null, q: query, ticket: ticket?.id ?? null, from: ticket || !span ? null : new Date(Date.now() - span).toISOString(), limit };
    const r = await scans.overview(f);
    if (mine !== request.current) return;
    if (r.ok) { setRows(r.value.rows); setTotals(r.value.totals); setError(''); } else setError(r.error);
  }, [place, result, period, query, ticket, limit]);
  useEffect(() => { setRows(null); void load(); }, [load]);
  // De noche se mira en vivo: se actualiza solo cada 15 segundos.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15_000);
    return () => clearInterval(id);
  }, [load]);

  const reasons = totals ? topReasons(totals) : [];

  return (
    <>
      <PageHeader title="Escaneos de QR" />

      {ticket && (
        <p role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-chrome/10 px-4 py-2.5 text-[15px] font-medium">
          <span>Historial de la entrada de <b>{ticket.name}</b>: todas las veces que se leyó su QR.</span>
          <Button size="sm" variant="ghost" onClick={() => setTicket(null)}>Ver todos los escaneos</Button>
        </p>
      )}

      <div role="tablist" aria-label="Lugar" className="mb-5 inline-flex rounded-[var(--radius-ctl)] border border-line-strong p-1">
        {PLACES.map((p) => (
          <button key={p.id || 'todos'} id={`tab-${p.id || 'todos'}`} type="button" role="tab" aria-selected={place === p.id} aria-controls="scan-panel" onClick={() => setPlace(p.id)}
            className={`min-h-10 cursor-pointer rounded-[8px] px-5 text-[15px] font-semibold ${place === p.id ? 'bg-chrome text-on-chrome' : 'text-muted hover:text-ink'}`}>{p.label}</button>
        ))}
      </div>

      <div id="scan-panel" role="tabpanel" aria-labelledby={`tab-${place || 'todos'}`}>
        {error && !rows && <ErrorState title="No pudimos cargar los escaneos." message={error} retry={() => void load()} />}
        {!rows && !error && <SectionSkeleton />}
        {totals && rows && (
          <>
            <StatGrid>
              <Stat label="Escaneos" value={String(totals.total)} sub={`${totals.door} en puerta · ${totals.bar} en barra`} />
              <Stat label="Válidos" value={String(totals.valid)} tone={totals.valid ? 'ok' : undefined} sub={totals.manual ? `${totals.manual} a mano desde la lista` : 'Pasaron bien'} />
              <Stat label="Rechazados" value={String(totals.invalid)} tone={totals.invalid ? 'warn' : undefined} sub={reasons[0] ? `El más común: ${reasons[0].label.toLowerCase()}` : 'Ninguno'} />
              <Stat label="Sin señal" value={String(totals.offline)} sub="Ingresos que se subieron después" />
            </StatGrid>

            {reasons.length > 0 && (
              <section aria-labelledby="scan-reasons" className="mt-5">
                <SectionLabel id="scan-reasons">Por qué se rechazaron</SectionLabel>
                <ul className="flex flex-wrap gap-2">
                  {reasons.map((r) => (
                    <li key={r.reason} className="rounded-full border border-line bg-surface px-3 py-1.5 text-[14px]"><b className="num">{r.count}</b> · {r.label}</li>
                  ))}
                </ul>
              </section>
            )}

            <form role="search" className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]" onSubmit={(e) => e.preventDefault()}>
              <Field label="Buscar"><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, DNI, tipo de entrada, puerta o quién escaneó" /></Field>
              <Field label="Resultado">
                <select className="input" value={result} onChange={(e) => setResult(e.target.value as typeof result)}>
                  <option value="">Todos</option><option value="validos">Válidos</option><option value="invalidos">Rechazados</option>
                </select>
              </Field>
              <Field label="Período">
                <select className="input" value={period} disabled={!!ticket} onChange={(e) => setPeriod(e.target.value as typeof period)}>{PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
              </Field>
            </form>

            <section aria-labelledby="scan-list" className="mt-6">
              <SectionLabel id="scan-list">Escaneos · {totals.rows}</SectionLabel>
              {rows.length === 0 ? (
                <EmptyState title="No hay escaneos con esos filtros">{result || query || place ? 'Probá sacar algún filtro.' : 'Cada QR que se lea en la puerta o en la barra aparece acá al instante.'}</EmptyState>
              ) : (
                <ListBox className="!px-0 sm:!px-0">
                  <ul>
                    {rows.map((s) => (
                      <ScanItem key={s.id} s={s} open={openId === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)}
                        onHistory={ticket || !s.ticketId ? undefined : () => setTicket({ id: s.ticketId!, name: s.name ?? 'esta persona' })} />
                    ))}
                  </ul>
                </ListBox>
              )}
              {rows.length >= limit && <div className="mt-3 flex justify-center"><Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Ver más</Button></div>}
            </section>
          </>
        )}
      </div>
    </>
  );
}

function ScanItem({ s, open, onToggle, onHistory }: { s: Scan; open: boolean; onToggle: () => void; onHistory?: () => void }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2">
        <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${s.ok ? 'bg-ok' : 'bg-bad'}`} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[15px] font-semibold">{s.name ?? (s.qr ? 'QR desconocido' : 'Sin nombre')}</span>
            {s.vip && <Badge tone="vio">VIP</Badge>}
          </span>
          <span className="block truncate text-[14px] text-muted">{[s.type, s.place === 'barra' ? 'Barra' : s.gate ?? 'Puerta', s.who].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <Badge tone={s.ok ? 'ok' : 'bad'}>{resultText(s)}</Badge>
          <span className="num text-[13px] text-faint">{time(s.at)}{s.action === 'sin_senal' ? ' · sin señal' : ''}</span>
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-line bg-surface-2/50 px-4 py-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            <Fig label="Qué pasó" value={ACTION_LABEL[s.action] ?? s.action} />
            <Fig label="Hora" value={dateTime(s.at)} />
            {s.action === 'sin_senal' && <Fig label="Se subió" value={dateTime(s.uploadedAt)} />}
            <Fig label="DNI" value={s.dni} />
            <Fig label="Tipo de entrada" value={s.type} />
            <Fig label={s.place === 'barra' ? 'Saldo en ese momento' : 'Saldo de consumición'} value={s.balance == null ? null : money(s.balance)} />
            <Fig label="Debía (seña)" value={s.due ? money(s.due) : null} />
            <Fig label="Grupo" value={s.groupSize ? `${s.groupSize} personas` : null} />
            <Fig label="Puesto" value={s.place === 'barra' ? 'Barra' : s.gate} />
            <Fig label="Escaneó" value={s.who} />
            <Fig label="Celular" value={s.device} />
            <Fig label="QR" value={s.fixed == null ? null : s.fixed ? 'El de la entrada (fijo)' : 'El que cambia cada 30 s'} />
            <Fig label="Comienzo del QR leído" value={s.qr} />
            <Fig label="Entrada" value={s.ticketId ? s.ticketId.slice(0, 8) : null} />
          </dl>
          {onHistory && <div><Button variant="secondary" onClick={onHistory}>Ver todos los escaneos de esta entrada</Button></div>}
        </div>
      )}
    </li>
  );
}

function Fig({ label, value }: { label: string; value?: string | number | null }) {
  if (value === null || value === undefined || value === '') return null;
  return <div className="min-w-0"><dt className="text-[13px] text-muted">{label}</dt><dd className="break-words text-[15px] font-medium">{value}</dd></div>;
}
