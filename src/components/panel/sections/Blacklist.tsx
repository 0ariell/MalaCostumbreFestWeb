import { useState, type SyntheticEvent } from 'react';
import { api, useDB } from '@/lib/data';
import { dateTime } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Empty, Field, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader, nameOf } from './shared';
import { ConfirmButton } from '../ConfirmButton';
import { dniIssue, normalizeDni } from '@/lib/domain/validation';
import { useConfirm } from '@/components/ui/useConfirm';

export default function Blacklist() {
  const db = useDB();
  const [f, setF] = useState({ name: '', dni: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    // Un DNI mal escrito bloquearía a otra persona en la puerta: se valida y se pide confirmar con nombre y DNI.
    const issue = dniIssue(f.dni);
    if (issue) return report({ ok: false, error: issue }, '');
    const dni = normalizeDni(f.dni);
    if (!(await confirm({ title: '¿Bloquear a esta persona?', text: <>Se bloquea a <b>{f.name.trim()}</b> (DNI <b>{dni}</b>): no va a poder comprar ni entrar. Revisá que el DNI sea el correcto.</>, ok: 'Bloquear', danger: true }))) return;
    setBusy(true);
    const res = await api.blockDni({ ...f, dni });
    setBusy(false);
    if (report(res, `${f.name} bloqueado: no puede comprar ni entrar`)) setF({ name: '', dni: '', reason: '' });
  }
  return (
    <>
      <PageHeader title="Personas bloqueadas" />
      <Card>
        <CardTitle>Bloquear un DNI</CardTitle>
        <form onSubmit={submit} className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))]">
          <Field label="Nombre"><input id="bl-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="DNI"><input id="bl-dni" className="input" inputMode="numeric" autoComplete="off" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
          <Field label="Motivo"><input id="bl-reason" className="input" required value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
          <Button type="submit" variant="danger" loading={busy}>Bloquear</Button>
        </form>
        <p className="mt-3 text-xs text-faint">Un DNI bloqueado no puede comprar, no puede recibir transferencias, no entra en listas y la puerta lo marca en rojo.</p>
      </Card>
      <Card className="mt-4">
        <CardTitle>Bloqueados</CardTitle>
        {db.blacklist.length ? (
          <TableWrap>
            <thead><tr><th>Nombre</th><th>DNI</th><th>Motivo</th><th>Desde</th><th>Por</th><th /></tr></thead>
            <tbody>
              {db.blacklist.map((b) => (
                <tr key={b.dni}>
                  <td>{b.name}</td><td className="num">{b.dni}</td><td className="text-muted">{b.reason}</td><td className="num text-muted">{dateTime(b.at)}</td><td className="text-muted">{nameOf(db, b.by)}</td>
                  <td className="text-right"><ConfirmButton label="Desbloquear" confirm={`¿Desbloquear a ${b.name}?`} onConfirm={async () => report(await api.unblockDni(b.dni), `${b.name} desbloqueado`)} /></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : <Empty>No hay nadie bloqueado.</Empty>}
      </Card>
      {dialog}
    </>
  );
}
