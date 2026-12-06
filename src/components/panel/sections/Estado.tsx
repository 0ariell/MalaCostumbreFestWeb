import { useSession } from '@/lib/data';
import { toAudit, useAuditRows } from '@/lib/data/lists';
import { dateTime } from '@/lib/domain/money';
import { readiness, type ReadyItem } from '@/lib/domain/readiness';
import type { DB } from '@/lib/domain/types';
import { EVENT_CONTENT } from '@/config/event';
import { FEATURES, PLAN_URL } from '@/config/features';
import { Card, CardTitle, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/data';
import { report } from '@/components/ui/toast';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MailStatus } from '@/lib/data/supabase/mail';
import { Icon } from '@/components/ui/Icon';
import { PageHeader, RefsGate, useBaseDB } from './shared';
import { LoadingState } from '@/components/ui/LoadingState';
import { recordError } from '@/lib/errorLog';
import { shortDate } from '@/lib/data/supabase/events';

export const readinessOf = (db: DB) => readiness(db, { ...FEATURES, contactEmail: Boolean(EVENT_CONTENT.contactEmail) });

/** Puesta en marcha: qué falta para abrir la venta, con progreso (docs/historico/12-plan-maestro.md). */
function EstadoBody() {
  const db = useBaseDB();
  const r = useMemo(() => readinessOf(db), [db]);
  const ev = db.event;
  const { user } = useSession();
  // El último cambio del historial: se pide solo ese (F5.4), no "toda la base".
  const lastRows = useAuditRows(1);
  const last = useMemo(() => toAudit(lastRows.data ?? [], new Map(db.profiles.map((p) => [p.id, p.name])))[0], [lastRows.data, db.profiles]);
  return (
    <>
      <PageHeader title="Puesta en marcha" description={<>Qué falta para vender <b className="font-semibold text-ink">{ev.name} · {shortDate(ev.date)} · {ev.venue}</b>. Cada paso dice por qué importa y dónde se hace.</>} />
      <p className="-mt-3 mb-5 text-[16px] text-muted">
        Esta lista es la misma para todos los dueños y se actualiza sola.
        {last && <> Último cambio: <b className="font-medium text-ink">{last.actorId === user?.id ? 'vos' : last.actorName.split(' ')[0]}</b> · {dateTime(last.at)} · <a className="underline" href="/panel/auditoria">ver historial</a></>}
      </p>
      <div className="flex flex-col gap-5">
        <ReadinessSummary r={r} />
        <ol className="flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-box)] border border-line bg-surface">
          {r.items.map((item, i) => <Step key={item.id} item={item} n={i + 1} />)}
        </ol>
        <BackupCard />
        <MailCard />
        <p className="text-[16px] text-muted">
          El paso a paso completo, con quién hace cada cosa, está en el{' '}
          <a className="font-medium text-ink underline" href={PLAN_URL} target="_blank" rel="noopener">plan maestro</a>.
        </p>
      </div>
    </>
  );
}

function MailCard() {
  const [state, setState] = useState<MailStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); const r = await api.mailStatus(); setLoading(false);
    if (r.ok) { setState(r.value); setError(''); } else { recordError(r.error, { area: 'estado de mails', source: 'proveedor de correo' }); setError(r.error); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <Card as="section">
    <CardTitle>Mails de entradas</CardTitle>
    {loading && <LoadingState label="Consultando envíos…" />}
    {error ? <p role="alert" className="text-sm text-bad">{error}</p> : state && <div aria-live="polite" className="flex flex-col gap-2 text-sm">
      <p>{state.configured ? 'Envío conectado.' : 'Envío pendiente de configurar. Las entradas quedan guardadas para mandarlas cuando se conecte.'}</p>
      <p className="num">{state.sent} aceptados por el proveedor · {state.pending} pendientes · {state.failed} con error</p>
      {state.last_error && <p className="text-warn-ink">{state.last_error}</p>}
      {state.last_failure && <p className="break-words text-bad">Último error: {state.last_failure.to} · {state.last_failure.error}</p>}
      {state.checked_at && <p className="text-muted">Última revisión: {dateTime(state.checked_at)}.</p>}
    </div>}
    <div className="mt-4 flex flex-wrap gap-2">
      <Button disabled={!state?.configured || busy} loading={busy} onClick={async () => {
        setBusy(true); const r = await api.mailTest(); setBusy(false);
        if (report(r, 'Prueba solicitada al mail de tu cuenta. Revisá también Spam.')) void load();
      }}>Mandarme un mail de prueba</Button>
      <Button variant="ghost" loading={loading} onClick={load}>Actualizar estado</Button>
    </div>
  </Card>;
}

export function ReadinessSummary({ r, link }: { r: ReturnType<typeof readiness>; link?: boolean }) {
  const next = r.items.find((i) => i.required && i.state !== 'ok');
  return (
    <Card as="section" className="p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-semibold">{r.done === r.total ? 'Todo listo' : 'Para abrir la venta'}</h2>
        <p className="num text-[16px] text-muted"><b className="text-[22px] text-ink">{r.done}</b> de {r.total} listos</p>
      </div>
      <div className="mt-3"><Progress value={r.done} max={r.total} tone={r.done === r.total ? 'ok' : 'chrome'} thick /></div>
      {next && (
        <p className="mt-3 text-[16px]">
          <span className="text-muted">Siguiente: </span>
          {next.href ? <a className="font-semibold text-chrome underline" href={next.href}>{next.title}</a> : <b className="font-semibold">{next.title}</b>}
        </p>
      )}
      {link && <a href="/panel/estado" className="mt-3 inline-flex min-h-10 items-center gap-1 text-[15px] font-medium text-ink underline">Ver la lista completa<Icon name="chevron" size={16} /></a>}
    </Card>
  );
}

const MARK = {
  ok: { cls: 'bg-ok text-white', label: 'Listo' },
  todo: { cls: 'border-2 border-line-strong text-muted', label: 'Falta' },
  warn: { cls: 'bg-warn text-[#1b1200]', label: 'Revisar' },
  external: { cls: 'border-2 border-dashed border-line-strong text-muted', label: 'Fuera del panel' },
} as const;

function Step({ item, n }: { item: ReadyItem; n: number }) {
  const m = MARK[item.state];
  const done = item.state === 'ok';
  const action = item.href && !done
    ? <a href={item.href} className="inline-flex min-h-10 items-center gap-1 font-semibold text-chrome">Ir<Icon name="chevron" size={16} /></a>
    : item.plan && !done
      ? <a href={PLAN_URL} target="_blank" rel="noopener" className="inline-flex min-h-10 items-center text-sm font-medium whitespace-nowrap text-muted underline">{item.plan}</a>
      : null;
  return (
    <li className={`flex items-start gap-3.5 px-4 py-3.5 sm:px-5 ${done ? 'opacity-75' : ''}`}>
      <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold ${m.cls}`} aria-hidden>
        {done ? <Icon name="check" size={13} className="text-white" /> : item.state === 'warn' ? <Icon name="alert" size={13} className="text-[#1b1200]" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">
          {item.title}
          <span className="sr-only"> · {m.label}</span>
          {!item.required && <span className="ml-2 text-[13px] font-normal text-muted">opcional</span>}
        </p>
        {!done && <p className="mt-0.5 text-sm text-muted">{item.why}</p>}
        {item.detail && !done && <p className={`mt-1 text-sm ${item.state === 'warn' ? 'text-warn-ink' : 'text-ink/80'}`}>{item.detail}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </li>
  );
}

/** Respaldo: automático todos los días en Supabase + descarga para guardar afuera. */
function BackupCard() {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    const res = await api.backupExport();
    setBusy(false);
    if (!res.ok) return void report(res, '');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
    const url = URL.createObjectURL(new Blob([JSON.stringify(res.value, null, 1)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `mala-costumbre-respaldo-${stamp}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    report(res, 'Copia descargada: guardala en tu compu o en Drive');
  }
  return (
    <Card as="section">
      <CardTitle>Copia de seguridad</CardTitle>
      <p className="mt-3 text-[16px] text-muted">
        Todos los días a las 6 de la mañana se guarda una copia completa dentro de Supabase (quedan las de los últimos 14 días).
        Además, podés descargar una copia ahora para tenerla fuera del sistema. Conviene hacerlo antes de abrir la venta y la mañana después de la fiesta.
      </p>
      <Button className="mt-4" loading={busy} onClick={download}>Descargar copia</Button>
    </Card>
  );
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function Estado() {
  return <RefsGate><EstadoBody /></RefsGate>;
}
