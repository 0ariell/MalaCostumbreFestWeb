import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useSession } from '@/lib/data';
import type { InboundEmail } from '@/lib/data/supabase/inbox';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, Stat, StatGrid } from '@/components/ui/primitives';
import { PageHeader } from './shared';
import { useLiveRefresh } from '@/lib/realtime/changes';
import { LoadingState } from '@/components/ui/LoadingState';

const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });

export default function Bandeja() {
  const { can } = useSession();
  const [emails, setEmails] = useState<InboundEmail[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const selected = useMemo(() => emails.find((email) => email.id === selectedId) ?? emails[0] ?? null, [emails, selectedId]);
  const unread = emails.filter((email) => !email.readAt).length;

  const load = useCallback(async (background = false) => {
    if (background) setRefreshing(true); else setLoading(true);
    setError('');
    const result = await api.inboxList();
    if (result.ok) {
      setEmails(result.value);
      setSelectedId((current) => current && result.value.some((email) => email.id === current) ? current : result.value[0]?.id ?? null);
    } else setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => { if (can('inbox.view')) void load(); }, [can, load]);
  useLiveRefresh(['inbound_emails'], () => { if (can('inbox.view')) void load(); }, 60_000);

  async function selectEmail(email: InboundEmail) {
    setSelectedId(email.id);
    if (email.readAt) return;
    const result = await api.inboxMarkRead(email.id, true);
    if (result.ok) setEmails((current) => current.map((item) => item.id === email.id ? { ...item, readAt: new Date().toISOString() } : item));
  }

  if (!can('inbox.view')) return null;

  return (
    <>
      <PageHeader title="Bandeja de entrada" description="Mails enviados a entradas@malacostumbrefest.com.ar.">
        <Button size="sm" variant="ghost" onClick={() => void load(true)} loading={refreshing}>Actualizar</Button>
      </PageHeader>
      {error && <div role="alert" className="mb-5 rounded-[var(--radius-box)] border border-bad/40 bg-bad/8 px-4 py-3 text-sm text-bad-ink">{error}</div>}
      <StatGrid>
        <Stat label="Mensajes" value={emails.length} />
        <Stat label="Sin leer" value={unread} tone={unread ? 'warn' : 'ok'} />
      </StatGrid>
      {loading && !emails.length ? <LoadingState label="Cargando la bandeja…" detail="Buscando los mensajes recibidos." className="mt-5" /> : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
          <Card className="p-0">
            <div className="border-b border-line px-5 py-4"><CardTitle right={<span>{emails.length} total</span>}>Recibidos</CardTitle></div>
            {emails.length ? <div className="divide-y divide-line">{emails.map((email) => (
              <button key={email.id} type="button" onClick={() => void selectEmail(email)} className={`block w-full cursor-pointer px-5 py-4 text-left transition-colors hover:bg-surface-2 ${selected?.id === email.id ? 'bg-surface-2' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className={`min-w-0 truncate text-sm ${email.readAt ? 'font-medium' : 'font-bold'}`}>{email.sender || 'Remitente desconocido'}</p>
                  {!email.readAt && <span className="mt-1 size-2 shrink-0 rounded-full bg-chrome" aria-label="Sin leer" />}
                </div>
                <p className={`mt-1 truncate text-sm ${email.readAt ? 'text-muted' : 'font-semibold'}`}>{email.subject || '(Sin asunto)'}</p>
                <p className="mt-1 text-xs text-faint">{dateFormat.format(new Date(email.receivedAt))}</p>
              </button>
            ))}</div> : <Empty>Todavía no recibiste mails en esta bandeja.</Empty>}
          </Card>
          <Card className="min-h-[360px]">
            {selected ? <EmailDetail email={selected} /> : <Empty>Elegí un mail para ver el contenido.</Empty>}
          </Card>
        </div>
      )}
    </>
  );
}

function EmailDetail({ email }: { email: InboundEmail }) {
  return (
    <article>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {!email.readAt && <Badge tone="vio">Sin leer</Badge>}
            {email.attachmentCount > 0 && <Badge>{email.attachmentCount} adjunto{email.attachmentCount === 1 ? '' : 's'}</Badge>}
          </div>
          <h2 className="break-words text-lg font-bold">{email.subject || '(Sin asunto)'}</h2>
        </div>
        <time className="shrink-0 text-xs text-muted" dateTime={email.receivedAt}>{dateFormat.format(new Date(email.receivedAt))}</time>
      </div>
      <dl className="grid gap-2 border-b border-line py-4 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
        <dt className="text-muted">De</dt><dd className="break-all font-medium">{email.sender || '—'}</dd>
        <dt className="text-muted">Para</dt><dd className="break-all">{email.recipients.join(', ') || '—'}</dd>
        {email.cc.length > 0 && <><dt className="text-muted">CC</dt><dd className="break-all">{email.cc.join(', ')}</dd></>}
      </dl>
      <div className="whitespace-pre-wrap break-words pt-5 text-[15px] leading-7 text-ink">{email.textBody || 'Este mail no contiene texto plano visible.'}</div>
    </article>
  );
}
