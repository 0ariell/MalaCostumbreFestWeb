import { useState, type SyntheticEvent } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { teamRows } from '@/lib/domain/reports';
import { money } from '@/lib/domain/money';
import type { PromoterRow } from '@/lib/domain/reports';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, Field, Modal, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { MoneyInput } from '@/components/ui/MoneyInput';

export default function Equipo() {
  const db = useDB();
  const { user } = useSession();
  const team = teamRows(db, user!.id);
  const [receiving, setReceiving] = useState<PromoterRow | null>(null);
  const [invite, setInvite] = useState({ name: '', email: '' });
  const [busy, setBusy] = useState(false);

  async function sendInvite(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api.invitePromoter(invite);
    setBusy(false);
    if (report(res, res.ok ? `Invitación enviada a ${invite.email}. Su link: /r/${res.value.slug}` : '')) setInvite({ name: '', email: '' });
  }

  return (
    <>
      <PageHeader title="Mi equipo" />
      <Card>
        <CardTitle>Públicas de tu equipo</CardTitle>
        {team.length ? (
          <TableWrap>
            <thead><tr><th>Pública</th><th className="text-right">Vendidas</th><th className="text-right">Ingresaron</th><th className="text-right">Efectivo vendido</th><th className="text-right">Debe rendir</th><th className="text-right">Frees</th><th className="text-right">Comisión</th><th /></tr></thead>
            <tbody>
              {team.map((r) => {
                const p = db.promoters.find((x) => x.userId === r.userId)!;
                return (
                  <tr key={r.userId}>
                    <td>{r.name} <span className="num text-xs text-faint">{r.slug.toUpperCase()}</span> {!r.active && <Badge tone="bad">Inactiva</Badge>}</td>
                    <td className="num text-right">{r.people}</td>
                    <td className="num text-right text-muted">{r.checkedIn}</td>
                    <td className="num text-right">{money(r.cash)}</td>
                    <td className={`num text-right ${r.owed > p.cashLimit * 0.85 ? 'text-bad-ink' : r.owed > 0 ? 'text-warn' : 'text-muted'}`}>{money(r.owed)}</td>
                    <td className="num text-right">{r.guests}/{r.guestQuota}</td>
                    <td className="num text-right">{money(r.commission)}</td>
                    <td className="text-right">{r.owed > 0 ? <Button size="sm" onClick={() => setReceiving(r)}>Recibir efectivo</Button> : <Badge tone="ok">Al día</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        ) : <Empty>Todavía no tenés públicas. Invitá a la primera abajo.</Empty>}
        <p className="mt-3 text-xs text-faint">Cuando una pública te da la plata, registrala con “Recibir efectivo”. Después se la entregás al owner, que la concilia en Caja.</p>
      </Card>

      <Card className="mt-4">
        <CardTitle>Invitar una pública</CardTitle>
        <form onSubmit={sendInvite} className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))]">
          <Field label="Nombre"><input id="iv-name" className="input" required value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} /></Field>
          <Field label="Mail"><input id="iv-email" className="input" type="email" required value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></Field>
          <Button type="submit" variant="primary" loading={busy}>Enviar invitación</Button>
        </form>
        <p className="mt-3 text-xs text-faint">Le llega un mail para crear su contraseña. Arranca con 10 lugares de lista free y un tope de $100.000 en efectivo (el owner los puede cambiar).</p>
      </Card>

      <ReceiveModal row={receiving} onClose={() => setReceiving(null)} />
    </>
  );
}

function ReceiveModal({ row, onClose }: { row: PromoterRow | null; onClose: () => void }) {
  const [amount, setAmount] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  if (!row) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const value = amount === '' ? row.owed : amount;
  const issue = value < 1 ? 'Escribí cuánto recibiste.' : value > row.owed ? `No puede ser más de lo que debe (${money(row.owed)}).` : '';
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (issue) return document.getElementById('rc-amount')?.focus();
    setBusy(true);
    const res = await api.receiveCash(row!.userId, value);
    setBusy(false);
    if (report(res, `Registrado: recibiste ${money(value)} de ${row!.name}`)) { setAmount(''); onClose(); }
  }
  return (
    <Modal open onClose={onClose} title={`Recibir efectivo de ${row.name.split(' ')[0]}`}>
      <p className="text-sm text-muted">{row.name} tiene {money(row.owed)} sin rendir. Contá la plata y registrá lo que recibiste.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Monto recibido" error={issue} errorId="rc-amount-err"><MoneyInput id="rc-amount" aria-invalid={issue ? true : undefined} aria-describedby={issue ? 'rc-amount-err' : undefined} className="input num" value={amount === '' ? row.owed : amount} onChange={(e) => setAmount(Number(e.target.value))} /></Field>
        <Button type="submit" variant="primary" loading={busy} disabled={!!issue}>Registrar {money(value)}</Button>
      </form>
    </Modal>
  );
}
