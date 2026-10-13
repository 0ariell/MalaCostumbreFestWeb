import { useState, type SyntheticEvent } from 'react';
import { api, useDB } from '@/lib/data';
import { dateTime } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Empty, Field, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader, nameOf } from './shared';

export default function Personas bloqueadas() {
  const db = useDB();
  const [f, setF] = useState({ name: '', dni: '', reason: '' });
  const [busy, setBusy] = useState(false);
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api.blockDni(f);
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
          <Field label="DNI"><input id="bl-dni" className="input" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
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
                  <td className="text-right"><Button size="sm" variant="ghost" onClick={async () => report(await api.unblockDni(b.dni), `${b.name} desbloqueado`)}>Desbloquear</Button></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : <Empty>No hay nadie bloqueado.</Empty>}
      </Card>
    </>
  );
}
