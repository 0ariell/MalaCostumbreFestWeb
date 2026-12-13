import { useConfirm } from '@/components/ui/useConfirm';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { dateTime } from '@/lib/domain/money';
import { Badge, Card, CardTitle, Empty, Stat, StatGrid } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { clearErrorLogs, getErrorLogs, subscribeErrorLogs, type ErrorLog } from '@/lib/errorLog';
import { PageHeader } from './shared';

const snapshot = () => getErrorLogs();
const emptyLogs: ErrorLog[] = [];

export default function Developer() {
  const { confirm, dialog } = useConfirm();
  const logs = useSyncExternalStore(subscribeErrorLogs, snapshot, () => emptyLogs);
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const filtered = useMemo(() => logs.filter((log) => !term || `${log.summary} ${log.message} ${log.area} ${log.path}`.toLowerCase().includes(term)), [logs, term]);
  const occurrences = logs.reduce((total, log) => total + log.count, 0);

  function exportLogs() {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: `mala-costumbre-errores-${new Date().toISOString().slice(0, 10)}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function clear() {
    if (logs.length && await confirm({ title: '¿Borrar el registro de errores?', text: 'Solo se borra el de este navegador.', ok: 'Borrar', danger: true })) clearErrorLogs();
  }

  return (
    <>
      <PageHeader title="Soporte técnico" description="Errores capturados por la aplicación, resumidos para poder resolverlos." >
        <Button size="sm" onClick={exportLogs} disabled={!logs.length}>Exportar JSON</Button>
        <Button size="sm" variant="ghost" onClick={clear} disabled={!logs.length}>Borrar registro</Button>
      </PageHeader>
      <div className="flex flex-col gap-5">
        <Card className="border-chrome/30 bg-surface-2">
          <p className="text-sm text-muted">Se guardan en este navegador los errores de pantallas, cargas y operaciones fallidas. Si está configurado Sentry, también se envían allí. Los errores repetidos se agrupan y muestran cuántas veces ocurrieron.</p>
        </Card>
        <StatGrid>
          <Stat label="Errores distintos" value={logs.length} />
          <Stat label="Ocurrencias" value={occurrences} />
        </StatGrid>
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Registro de errores</CardTitle>
            <input className="input max-w-xs" type="search" aria-label="Buscar error, área o ruta" autoComplete="off" spellCheck={false} placeholder="Buscar error, área o ruta…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {filtered.length ? <div className="divide-y divide-line">{filtered.map((log) => <ErrorRow key={log.id} log={log} />)}</div> : <Empty>{logs.length ? 'No hay errores que coincidan.' : 'Todavía no se registraron errores en este navegador.'}</Empty>}
        </Card>
      </div>
      {dialog}
    </>
  );
}

function ErrorRow({ log }: { log: ErrorLog }) {
  return (
    <article className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="bad">{log.count > 1 ? `${log.count} veces` : 'Error'}</Badge>
            <b className="[overflow-wrap:anywhere]">{log.summary}</b>
          </div>
          <p className="mt-1 text-sm text-muted">{log.explanation}</p>
        </div>
        <span className="shrink-0 text-xs text-faint">{dateTime(log.at)}</span>
      </div>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-3">
        <div><dt className="text-faint">Área</dt><dd>{log.area}</dd></div>
        <div><dt className="text-faint">Origen</dt><dd>{log.source}</dd></div>
        <div><dt className="text-faint">Ruta</dt><dd className="break-all">{log.path}</dd></div>
      </dl>
      <details className="group mt-3 rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-muted">Ver detalle técnico</summary>
        <p className="mt-2 break-words text-xs text-bad-ink">{log.message}</p>
        {log.stack && <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-[11px] text-faint">{log.stack}</pre>}
      </details>
    </article>
  );
}
