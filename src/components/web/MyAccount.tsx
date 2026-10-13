import { useState, type SyntheticEvent } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { dateTime, money } from '@/lib/domain/money';
import type { Ticket } from '@/lib/domain/types';
import { Button, LinkButton } from '@/components/ui/Button';
import { Badge, Card, Field, ListRow, Modal } from '@/components/ui/primitives';
import { TicketQR } from '@/components/ui/QR';
import { report, Toaster } from '@/components/ui/toast';

export default function MyAccount() {
  const { user } = useSession();
  const db = useDB();
  const [transfer, setTransfer] = useState<Ticket | null>(null);
  const [staticQr, setStaticQr] = useState<Record<string, boolean>>({});

  if (!user)
    return (
      <Card className="mx-auto max-w-md p-6 text-center">
        <h1 className="display mb-2 text-2xl">Tus entradas</h1>
        <p className="mb-5 text-muted">Ingresá con el mail con el que compraste.</p>
        <LinkButton href="/login?next=/mi-cuenta" variant="primary">Ingresar</LinkButton>
      </Card>
    );

  const mine = db.tickets.filter((t) => t.ownerId === user.id && t.status !== 'anulada');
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

      {mine.length === 0 && (
        <Card className="text-center">
          <p className="mb-4 text-muted">Todavía no tenés entradas.</p>
          <LinkButton href="/#entradas" variant="primary">Comprar entradas</LinkButton>
        </Card>
      )}

      {mine.map((t) => {
        const type = db.ticketTypes.find((x) => x.id === t.ticketTypeId)!;
        const batch = db.batches.find((x) => x.id === t.batchId)!;
        const wallet = t.walletId ? db.wallets.find((w) => w.id === t.walletId) : undefined;
        const consumos = wallet ? db.barSales.filter((s) => s.walletId === wallet.id) : [];
        return (
          <Card key={t.id} as="article" className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
            <div className="flex flex-col items-center gap-2">
              {t.status === 'usada' ? (
                <div className="flex size-[180px] items-center justify-center rounded-[var(--radius-box)] border border-line-strong text-center text-sm text-muted">Ya ingresaste<br />{t.usedAt && dateTime(t.usedAt)}</div>
              ) : (
                <TicketQR ticketId={t.id} secret={t.qrSecret} mode={staticQr[t.id] ? 'static' : 'dynamic'} />
              )}
              {t.status === 'valida' && (
                <button className="cursor-pointer text-xs text-muted underline hover:text-ink" onClick={() => setStaticQr({ ...staticQr, [t.id]: !staticQr[t.id] })}>
                  {staticQr[t.id] ? 'Ver QR dinámico' : 'Ver QR del mail (respaldo)'}
                </button>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <Badge tone={t.status === 'valida' ? 'ok' : 'neutral'} dot>{t.status === 'valida' ? 'Válida' : 'Usada'}</Badge>
                <Badge>{type.name} · {batch.name}</Badge>
                {t.seatRole && <Badge tone="vio">{t.seatRole === 'titular' ? 'Titular de mesa' : 'Invitado de mesa'}</Badge>}
              </div>
              <h2 className="display text-2xl">Mala Costumbre</h2>
              <p className="text-muted">Vie 20/11 · Sucht · {t.holderName}{t.holderDni !== '—' && ` · DNI ${t.holderDni}`}</p>
              <p className="num text-xs text-faint">{t.id}</p>
              {wallet && (
                <div>
                  <div className="text-xs text-muted">{type.kind === 'mesa' ? 'Saldo compartido de la mesa' : 'Saldo en barra'}</div>
                  <div className="num text-xl font-semibold">{money(wallet.balance)} <span className="text-xs text-faint">de {money(wallet.initial)}</span></div>
                  {consumos.length > 0 && <div className="mt-1 text-xs text-faint">{consumos.length} consumo(s) · último {dateTime(consumos[consumos.length - 1]!.at)}</div>}
                </div>
              )}
              {t.status === 'valida' && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button size="sm" onClick={() => setTransfer(t)}>Transferir</Button>
                  <span className="text-xs text-faint">El día de la fiesta abrí esta pantalla en la puerta.</span>
                </div>
              )}
            </div>
          </Card>
        );
      })}

      {orders.length > 0 && (
        <Card as="section">
          <h2 className="mb-2 text-[15px] font-semibold">Tus compras</h2>
          {orders.map((o) => (
            <ListRow key={o.id}>
              <span className="min-w-0 truncate">
                {dateTime(o.createdAt)} · {o.items.map((i) => `${i.quantity}× ${db.ticketTypes.find((t) => t.id === i.ticketTypeId)?.name}`).join(', ')}
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={o.status === 'pagada' ? 'ok' : o.status === 'pendiente' ? 'warn' : 'neutral'}>{o.status}</Badge>
                <span className="num">{money(o.total)}</span>
              </span>
            </ListRow>
          ))}
        </Card>
      )}

      <TransferModal ticket={transfer} onClose={() => setTransfer(null)} />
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
      <p className="text-sm text-muted">La entrada pasa a la cuenta de la otra persona, a su nombre. Esto no se puede deshacer.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Nombre y apellido"><input id="tr-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="DNI"><input id="tr-dni" className="input" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
          <Field label="Mail"><input id="tr-email" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Button type="submit" variant="primary" loading={busy}>Transferir</Button>
      </form>
    </Modal>
  );
}
