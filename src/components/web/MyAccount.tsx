import { useEffect, useState, type SyntheticEvent } from 'react';
import { api, useDB, useLoadState, useSession } from '@/lib/data';
import { dateTime, money } from '@/lib/domain/money';
import type { Ticket } from '@/lib/domain/types';
import { Button, LinkButton } from '@/components/ui/Button';
import { Badge, Card, Field, ListRow, Modal, Tag } from '@/components/ui/primitives';
import { TicketQR } from '@/components/ui/QR';
import { report, Toaster } from '@/components/ui/toast';
import { withBoundary } from '@/lib/monitoring';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { sales } from '@/lib/data/supabase/sales';
import { MyBenefits } from './MyBenefits';

function MyAccount() {
  const { user, ready } = useSession();
  const db = useDB();
  const load = useLoadState();
  const [transfer, setTransfer] = useState<Ticket | null>(null);
  const [split, setSplit] = useState<{ lead: Ticket; left: number } | null>(null);
  const [staticQr, setStaticQr] = useState<Record<string, boolean>>({});
  // Las claves del QR no viajan con los datos: se piden aparte y solo llegan las de tus entradas.
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const ticketCount = db.tickets.filter((t) => t.ownerId === user?.id && t.status === 'valida').length;
  useEffect(() => {
    if (!user || !ticketCount) return;
    void api.ticketSecrets().then((r) => { if (r.ok) setSecrets(r.value); });
  }, [user?.id, ticketCount]);

  if (!ready) return <AccountSkeleton />;

  if (!user)
    return (
      <Card className="mx-auto max-w-md p-6 text-center">
        <h1 className="display mb-2 text-2xl">Tus entradas</h1>
        <p className="mb-5 text-muted">Ingresá con el mail con el que compraste.</p>
        <LinkButton href="/login?next=/mi-cuenta" variant="primary">Ingresar</LinkButton>
      </Card>
    );

  // Regla de los cuatro estados (plan 13 · A.1.2): nunca "no tenés entradas" antes de tener los datos.
  if (!load.ready)
    return load.error ? (
      <Card className="mx-auto max-w-md p-6 text-center">
        <h1 className="display mb-2 text-2xl">Tus entradas</h1>
        <p role="alert" className="mb-5 text-muted">{load.error}</p>
        <Button variant="primary" onClick={load.retry}>Reintentar</Button>
      </Card>
    ) : <AccountSkeleton />;

  // Plan 14: un QR por grupo. Se muestra la entrada del titular; las demás del grupo se cuentan.
  const owned = db.tickets.filter((t) => t.ownerId === user.id && t.status !== 'anulada');
  const groupOf = (lead: Ticket) => owned.filter((x) => (x.passId ?? x.id) === lead.id);
  const mine = owned.filter((t) => (t.passId ?? t.id) === t.id || !owned.some((x) => x.id === t.passId));
  const orders = db.orders.filter((o) => o.buyerId === user.id).slice().reverse();

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-[clamp(26px,4vw,36px)]">Tus entradas</h1>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted">
          <span>{user.email}{user.dni && ` · DNI ${user.dni}`}</span>
          <Button size="sm" variant="ghost" onClick={async () => { await api.logout(); location.href = '/'; }}>Salir</Button>
        </div>
      </div>

      <MyBenefits />

      {mine.length === 0 && (
        <Card className="text-center">
          <p className="mb-4 text-muted">Todavía no tenés entradas.</p>
          <LinkButton href="/#entradas" variant="primary">Comprar entradas</LinkButton>
        </Card>
      )}

      {mine.map((lead) => {
        const group = groupOf(lead);
        const size = group.length;
        const used = group.filter((x) => x.status === 'usada').length;
        const remaining = size - used;
        // El QR del titular sirve mientras quede alguien del grupo por entrar.
        const t = { ...lead, status: remaining > 0 ? 'valida' as const : 'usada' as const, usedAt: lead.usedAt ?? group.find((x) => x.usedAt)?.usedAt };
        const splittable = group.filter((x) => x.id !== lead.id && x.status === 'valida').length;
        const type = db.ticketTypes.find((x) => x.id === t.ticketTypeId)!;
        const batch = db.batches.find((x) => x.id === t.batchId)!;
        const wallet = t.walletId ? db.wallets.find((w) => w.id === t.walletId) : undefined;
        const consumos = wallet ? db.barSales.filter((s) => s.walletId === wallet.id) : [];
        return (
          <article key={t.id} className="card mx-auto w-full max-w-md overflow-hidden p-0 md:max-w-none md:grid md:grid-cols-[300px_minmax(0,1fr)]">
            {/* Talón con el QR: lo que se muestra en la puerta */}
            <div className="flex flex-col items-center gap-3 bg-surface-2 px-5 pt-6 pb-5">
              <div className="flex w-full items-center justify-between">
                <span className="display text-[15px]">Mala Costumbre</span>
                <Badge tone={t.status === 'valida' ? 'ok' : 'neutral'}>{t.status === 'valida' ? (size > 1 ? `Para ${size}` : 'Válida') : 'Usada'}</Badge>
              </div>
              {t.status === 'usada' ? (
                <div className="flex size-[220px] items-center justify-center rounded-[var(--radius-box)] border border-line-strong text-center text-[15px] text-muted">Ya ingresaste<br />{t.usedAt && dateTime(t.usedAt)}</div>
              ) : (
                secrets[t.id] || t.qrSecret ? <TicketQR ticketId={t.id} secret={secrets[t.id] || t.qrSecret} size={220} mode={staticQr[t.id] ? 'static' : 'dynamic'} /> : <div className="grid size-[220px] place-items-center rounded-[var(--radius-box)] bg-white/5 text-sm text-muted" role="status">Cargando QR…</div>
              )}
              {t.status === 'valida' && (secrets[t.id] || t.qrSecret) && <p className="text-center text-[13px] text-muted">Subí el brillo y mostrá esta pantalla en la puerta.</p>}
            </div>
            {/* Perforación */}
            <div className="relative h-0 border-t border-dashed border-line-strong md:hidden" aria-hidden>
              <span className="absolute -top-3 -left-3 size-6 rounded-full bg-bg" />
              <span className="absolute -top-3 -right-3 size-6 rounded-full bg-bg" />
            </div>
            <div className="flex min-w-0 flex-col gap-4 p-5">
              <div>
                <p className="text-xl font-bold">{t.holderName}</p>
                <p className="text-[15px] text-muted">{t.holderDni !== '—' ? `DNI ${t.holderDni} · ` : ''}Vie 20/11 · Sucht</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Tag>{type.name}</Tag>
                <Tag>{batch.name}</Tag>
                {type.vip && <Tag active>VIP</Tag>}
              </div>
              {size > 1 && (
                <p className="rounded-[var(--radius-ctl)] bg-violet/12 px-4 py-3 text-[15px]">
                  <b>Este QR hace entrar a {size} personas.</b> {used > 0 ? `Ya entraron ${used}, quedan ${remaining}.` : 'Pueden llegar juntos o de a partes: en la puerta se escanea cada vez.'}
                </p>
              )}
              {wallet && (
                <div className="rounded-[var(--radius-ctl)] bg-chrome/8 px-4 py-3">
                  <p className="text-sm text-muted">{type.kind === 'mesa' ? 'Saldo compartido de la mesa' : 'Saldo para la barra'}</p>
                  <p className="num text-2xl font-bold">{money(wallet.balance)} <span className="text-sm font-normal text-muted">de {money(wallet.initial)}</span></p>
                  {consumos.length > 0 && <p className="mt-1 text-[13px] text-muted">{consumos.length} consumo(s) · último {dateTime(consumos[consumos.length - 1]!.at)}</p>}
                </div>
              )}
              {t.status === 'valida' && (
                <div className="mt-auto grid grid-cols-2 gap-2">
                  {splittable > 0 && <Button className="col-span-2" onClick={() => setSplit({ lead, left: splittable })}>Repartir lugares</Button>}
                  <Button onClick={() => setTransfer(lead)}>{size > 1 ? 'Transferir el grupo' : 'Transferir'}</Button>
                  <Button variant="ghost" onClick={() => setStaticQr({ ...staticQr, [t.id]: !staticQr[t.id] })}>{staticQr[t.id] ? 'QR dinámico' : 'QR del mail'}</Button>
                </div>
              )}
              <p className="code text-[11px] text-faint">{t.id}</p>
            </div>
          </article>
        );
      })}

      {orders.length > 0 && (
        <Card as="section">
          <h2 className="mb-2 text-[15px] font-semibold">Tus compras</h2>
          {orders.map((o) => (
            <ListRow key={o.id}>
              <span className="min-w-0">
                {dateTime(o.createdAt)} · {o.items.map((i) => `${i.quantity}× ${db.ticketTypes.find((t) => t.id === i.ticketTypeId)?.name}`).join(', ')}
              </span>
              <span className="flex items-center gap-2">
                {o.status === 'pendiente' && o.payMethod === 'transferencia'
                  ? <LinkButton size="sm" href={`/checkout?orden=${o.id}&estado=transferencia`}>{o.transferReportedAt ? 'En revisión' : 'Ver cómo transferir'}</LinkButton>
                  : <Badge tone={o.status === 'pagada' ? 'ok' : o.status === 'pendiente' ? 'warn' : 'neutral'}>{o.status}</Badge>}
                <span className="num">{money(o.total)}</span>
              </span>
            </ListRow>
          ))}
        </Card>
      )}

      <TransferModal ticket={transfer} onClose={() => setTransfer(null)} />
      <SplitModal split={split} onClose={() => setSplit(null)} />
      <Toaster />
    </div>
  );
}

function TransferModal({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  const [f, setF] = useState({ name: '', dni: '', email: '' });
  const [busy, setBusy] = useState(false);
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (!ticket) return;
    setBusy(true);
    const res = await api.transferTicket(ticket.id, f);
    setBusy(false);
    if (report(res, `Entrada transferida a ${f.name}. Tu QR anterior ya no sirve.`)) { setF({ name: '', dni: '', email: '' }); onClose(); }
  }
  return (
    <Modal open={!!ticket} onClose={onClose} title="Transferir entrada">
      <p className="text-sm text-muted">La entrada pasa a la cuenta de la otra persona, a su nombre, y tu QR deja de servir. Si no tiene cuenta, la ve apenas se registre con ese mail. Esto no se puede deshacer.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Nombre y apellido"><input id="tr-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="DNI"><input id="tr-dni" className="input" inputMode="numeric" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
          <Field label="Mail"><input id="tr-email" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Button type="submit" variant="primary" loading={busy}>Transferir</Button>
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
      <p className="text-sm text-muted">Si alguien del grupo llega por su cuenta, pasale sus lugares: le aparecen en su cuenta con su propio QR (si no tiene cuenta, apenas se registre con ese mail). El saldo de consumición queda en tu QR.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="¿Cuántos lugares?" hint={`Podés repartir hasta ${split?.left ?? 0}.`}>
          <input id="sp-count" className="input num" type="number" inputMode="numeric" min={1} max={split?.left ?? 1} value={f.count} onChange={(e) => setF({ ...f, count: Math.max(1, Math.min(split?.left ?? 1, Number(e.target.value) || 1)) })} />
        </Field>
        <Field label="Nombre y apellido de quien los recibe"><input id="sp-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="DNI"><input id="sp-dni" className="input" inputMode="numeric" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
          <Field label="Mail"><input id="sp-email" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Button type="submit" variant="primary" loading={busy}>Repartir</Button>
      </form>
    </Modal>
  );
}

/** Esqueleto con la forma de la entrada (talón con QR + datos): sin saltos al cargar. */
function AccountSkeleton() {
  return (
    <SkeletonGroup label="Cargando tus entradas" className="mx-auto flex max-w-4xl flex-col gap-5">
      <Skeleton className="h-10 w-56" />
      <Skeleton className="mx-auto h-[420px] w-full max-w-md rounded-[var(--radius-box)] md:h-[300px] md:max-w-none" />
    </SkeletonGroup>
  );
}

export default withBoundary(MyAccount, 'web:mi-cuenta');
