import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { api, useDB, useLoadState, useSession } from '@/lib/data';
import type { Ticket } from '@/lib/domain/types';
import { Field, Modal } from '@/components/ui/primitives';
import { Flyer, Moment, Pill, PillLink, WebPage } from './ui';
import { report, Toaster } from '@/components/ui/toast';
import { withBoundary } from '@/lib/monitoring';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { LoadingState } from '@/components/ui/LoadingState';
import { sales } from '@/lib/data/supabase/sales';
import { AccountDashboard } from './AccountDashboard';

type QrSecretsState = { userId: string | null; values: Record<string, string> };
type QrLoadState = { userId: string | null; status: 'idle' | 'loading' | 'ready' | 'error' };

function MyAccount() {
  const { user, ready } = useSession();
  const db = useDB();
  const load = useLoadState();
  const [transfer, setTransfer] = useState<{ ticket: Ticket; size: number } | null>(null);
  const [split, setSplit] = useState<{ lead: Ticket; left: number } | null>(null);
  const [mailBusy, setMailBusy] = useState<string | null>(null);
  // Las claves del QR no viajan con los datos: se piden aparte y solo llegan las de tus entradas.
  const [secrets, setSecrets] = useState<QrSecretsState>({ userId: null, values: {} });
  const secretsRef = useRef(secrets);
  const [qrLoad, setQrLoad] = useState<QrLoadState>({ userId: null, status: 'idle' });
  const [qrAttempt, setQrAttempt] = useState(0);
  const ownedForQr = user ? db.tickets.filter((t) => t.ownerId === user.id && t.status !== 'anulada') : [];
  const qrTicketIds = ownedForQr
    .filter((lead) => ((lead.passId ?? lead.id) === lead.id || !ownedForQr.some((x) => x.id === lead.passId))
      && ownedForQr.some((x) => (x.passId ?? x.id) === lead.id && x.status === 'valida'))
    .map((t) => t.id)
    .sort();
  const qrTicketIdsKey = qrTicketIds.join(',');
  useEffect(() => {
    const userId = user?.id ?? null;
    if (!userId) {
      const empty = { userId: null, values: {} };
      secretsRef.current = empty;
      setSecrets(empty);
      setQrLoad({ userId: null, status: 'idle' });
      return;
    }

    const current = secretsRef.current.userId === userId ? secretsRef.current.values : {};
    if (secretsRef.current.userId !== userId) {
      const empty = { userId, values: {} };
      secretsRef.current = empty;
      setSecrets(empty);
    }
    if (!qrTicketIdsKey) {
      setQrLoad({ userId, status: 'idle' });
      return;
    }
    if (qrTicketIds.every((id) => current[id])) {
      setQrLoad({ userId, status: 'ready' });
      return;
    }

    let active = true;
    setQrLoad({ userId, status: 'loading' });
    void api.ticketSecrets().then((result) => {
      if (!active) return;
      if (!result.ok) {
        setQrLoad({ userId, status: 'error' });
        return;
      }
      const previous = secretsRef.current.userId === userId ? secretsRef.current.values : {};
      const next = { userId, values: { ...previous, ...result.value } };
      secretsRef.current = next;
      setSecrets(next);
      setQrLoad({ userId, status: qrTicketIds.every((id) => next.values[id]) ? 'ready' : 'error' });
    });
    return () => { active = false; };
  }, [user?.id, qrTicketIdsKey, qrAttempt]);

  if (!ready) return <AccountSkeleton />;

  if (!user) return <SignedOut />;

  // Regla de los cuatro estados (plan 13 · A.1.2): nunca "no tenés entradas" antes de tener los datos.
  if (!load.ready)
    return load.error ? (
      <WebPage><Moment>
        <Flyer size="md">No pudimos cargar tus entradas</Flyer>
        <p role="alert" className="text-muted">{load.error}</p>
        <Pill onClick={load.retry} className="w-full">Reintentar</Pill>
      </Moment></WebPage>
    ) : <AccountSkeleton />;

  return (
    <>
      <AccountDashboard
        user={user} db={db}
        secrets={secrets.userId === user.id ? secrets.values : {}}
        qrError={qrLoad.userId === user.id && qrLoad.status === 'error'}
        onRetryQR={() => setQrAttempt((n) => n + 1)}
        onTransfer={(ticket, size) => setTransfer({ ticket, size })}
        onSplit={(lead, left) => setSplit({ lead, left })}
        mailBusy={mailBusy}
        onResend={async (id) => {
          setMailBusy(id);
          try {
            const result = await api.resendTicketMail(id);
            report(result, result.ok ? `Pedimos el envío a ${result.value}. Revisá también Spam o Promociones.` : '');
          } finally { setMailBusy(null); }
        }}
        untilText={untilText} deadlineText={deadlineText}
      />
      <TransferModal transfer={transfer} onClose={() => setTransfer(null)} />
      <SplitModal split={split} onClose={() => setSplit(null)} />
      <Toaster />
    </>
  );
}

/** Límite en hora argentina (la fiesta es en Castelar), sin importar la zona del celular. */
const UNTIL = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
function untilText(d: Date) {
  const p = Object.fromEntries(UNTIL.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
}

const DEPOSIT_DEADLINE = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
function deadlineText(value: string) {
  const p = Object.fromEntries(DEPOSIT_DEADLINE.formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  return `el ${p.weekday} ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
}

function TransferModal({ transfer, onClose }: { transfer: { ticket: Ticket; size: number } | null; onClose: () => void }) {
  const [f, setF] = useState({ name: '', dni: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const group = (transfer?.size ?? 1) > 1;
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (!transfer) return;
    if (!sure) { setSure(true); return; }
    setBusy(true);
    const res = await api.transferTicket(transfer.ticket.id, f);
    setBusy(false);
    if (report(res, `${group ? 'Grupo transferido' : 'Entrada transferida'} a ${f.name}. Tu QR anterior ya no sirve.`)) { setF({ name: '', dni: '', email: '' }); setSure(false); onClose(); }
  }
  const edit = (patch: Partial<typeof f>) => { setSure(false); setF({ ...f, ...patch }); };
  return (
    <Modal open={!!transfer} onClose={onClose} title={group ? 'Transferir el grupo' : 'Transferir entrada'}>
      <p className="text-sm text-muted">
        {group
          ? `Pasan los ${transfer!.size} lugares que quedan, con el saldo de consumición si tiene, a la cuenta de la otra persona y a su nombre. Tu QR deja de servir. Para pasar solo algunos lugares, usá “Repartir lugares”.`
          : 'La entrada pasa a la cuenta de la otra persona, a su nombre, y tu QR deja de servir.'}
        {' '}Le llega su QR por mail y puede entrar con DNI, sin registrarse. Revisá bien el mail antes de confirmar. Esto no se puede deshacer.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Nombre y apellido"><input id="tr-name" className="input" required value={f.name} onChange={(e) => edit({ name: e.target.value })} minLength={3} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="DNI"><input id="tr-dni" className="input" inputMode="numeric" required pattern="[0-9. ]{7,10}" title="El DNI tiene 7 u 8 números" value={f.dni} onChange={(e) => edit({ dni: e.target.value })} /></Field>
          <Field label="Mail"><input id="tr-email" className="input" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={f.email} onChange={(e) => edit({ email: e.target.value })} /></Field>
        </div>
        {sure && <p role="status" className="text-sm font-semibold text-chrome">¿Seguro? Va a {f.name}, mail {f.email}. No se puede deshacer.</p>}
        <Pill type="submit" loading={busy} className="mt-2 w-full">{sure ? 'Sí, transferir' : group ? 'Transferir el grupo' : 'Transferir'}</Pill>
      </form>
    </Modal>
  );
}

/** Repartir: pasar algunos lugares del grupo a otra persona, que recibe su propio QR. */
function SplitModal({ split, onClose }: { split: { lead: Ticket; left: number } | null; onClose: () => void }) {
  const [f, setF] = useState({ name: '', dni: '', email: '', count: 1 });
  const [busy, setBusy] = useState(false);
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (!split) return;
    setBusy(true);
    const res = await sales.splitPass(split.lead.id, f.count, f);
    setBusy(false);
    if (report(res, `Listo: ${f.count === 1 ? '1 lugar pasó' : `${f.count} lugares pasaron`} a ${f.name}, con su propio QR.`)) { setF({ name: '', dni: '', email: '', count: 1 }); onClose(); }
  }
  return (
    <Modal open={!!split} onClose={onClose} title="Repartir lugares">
      <p className="text-sm text-muted">Si alguien del grupo llega por su cuenta, pasale sus lugares: recibe su propio QR por mail y puede entrar con DNI, sin registrarse. Si tiene cuenta, también lo ve en Mis entradas. Revisá bien el mail antes de confirmar. El saldo de consumición queda en tu QR.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="¿Cuántos lugares?" hint={`Podés repartir hasta ${split?.left ?? 0}.`}>
          <input id="sp-count" className="input num" type="number" inputMode="numeric" min={1} max={split?.left ?? 1} value={f.count} onChange={(e) => setF({ ...f, count: Math.max(1, Math.min(split?.left ?? 1, Number(e.target.value) || 1)) })} />
        </Field>
        <Field label="Nombre y apellido de quien los recibe"><input id="sp-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="DNI"><input id="sp-dni" className="input" inputMode="numeric" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
          <Field label="Mail"><input id="sp-email" className="input" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Pill type="submit" loading={busy} className="mt-2 w-full">Repartir</Pill>
      </form>
    </Modal>
  );
}

/** Esqueleto con la forma de la entrada (talón con QR + datos): sin saltos al cargar. */
/** Sin sesión. Lo usa también mi-cuenta.astro como primer dibujo cuando el navegador no tiene sesión guardada (F4.5). */
export function SignedOut() {
  return (
    <WebPage><Moment>
      <Flyer size="lg">Tus entradas</Flyer>
      <p className="text-muted">Ingresá con el mail con el que compraste.</p>
      <PillLink href="/login?next=/mi-cuenta" className="w-full">Ingresar</PillLink>
    </Moment></WebPage>
  );
}

export function AccountSkeleton() {
  return (
    <WebPage wide>
      <SkeletonGroup label="Cargando tus entradas" className="flex flex-col gap-10">
        <LoadingState label="Buscando tus entradas…" detail="Reuniendo tus compras y los códigos QR." />
        <Skeleton className="h-[520px] w-full max-w-[380px] rounded-[18px]" />
      </SkeletonGroup>
    </WebPage>
  );
}

export default withBoundary(MyAccount, 'web:mi-cuenta');
