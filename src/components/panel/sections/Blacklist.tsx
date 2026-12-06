import { useState, type SyntheticEvent } from 'react';
import { api } from '@/lib/data';
import { useBlacklist } from '@/lib/data/lists';
import { dateTime } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Empty, Field, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { LoadError, PageHeader, RefsGate, nameOf, useBaseDB } from './shared';
import { ConfirmButton } from '../ConfirmButton';
import { dniIssue, normalizeDni } from '@/lib/domain/validation';
import { useConfirm } from '@/components/ui/useConfirm';
import { BulkBar, SelectBox, useSelection } from '../Bulk';

function BlacklistBody() {
  const db = useBaseDB();
  // La lista la pide la pantalla (F5.4); los nombres de quién bloqueó salen de los datos básicos.
  const list = useBlacklist();
  const blacklist = list.data ?? [];
  const [f, setF] = useState({ name: '', dni: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  const sel = useSelection(blacklist.map((b) => b.dni));
  const [bulkBusy, setBulkBusy] = useState(false);
  async function unblockMany() {
    const people = blacklist.filter((b) => sel.has(b.dni));
    if (!await confirm({ title: `¿Desbloquear a ${people.length}?`, text: `${people.map((b) => `${b.name} (${b.dni})`).join(', ')}. Van a poder comprar y entrar de nuevo.`, ok: 'Desbloquear' })) return;
    setBulkBusy(true);
    if (report(await api.unblockDnis(sel.list), `Listo: ${people.length} desbloqueados.`)) sel.clear();
    setBulkBusy(false);
  }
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
        {!list.data ? (list.error ? <LoadError message={list.error} retry={() => void list.refetch()} /> : <p className="py-4 text-sm text-muted" aria-live="polite">Cargando la lista…</p>)
        : blacklist.length ? (
          <TableWrap>
            <thead><tr>{blacklist.length > 1 && <th className="w-12"><SelectBox checked={sel.all} indeterminate={sel.some} onChange={() => sel.setAll(!sel.all)} label={sel.all ? 'Quitar la selección' : 'Seleccionar a todos los bloqueados'} /></th>}<th>Nombre</th><th>DNI</th><th>Motivo</th><th>Desde</th><th>Por</th><th /></tr></thead>
            <tbody>
              {blacklist.map((b) => (
                <tr key={b.dni} className={sel.has(b.dni) ? 'bg-chrome/5' : ''}>
                  {blacklist.length > 1 && <td><SelectBox checked={sel.has(b.dni)} onChange={() => sel.toggle(b.dni)} label={`Seleccionar a ${b.name}`} /></td>}
                  <td>{b.name}</td><td className="num">{b.dni}</td><td className="text-muted">{b.reason}</td><td className="num text-muted">{dateTime(b.at)}</td><td className="text-muted">{nameOf(db, b.by)}</td>
                  <td className="text-right"><ConfirmButton label="Desbloquear" confirm={`¿Desbloquear a ${b.name}?`} onConfirm={async () => report(await api.unblockDni(b.dni), `${b.name} desbloqueado`)} /></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : <Empty>No hay nadie bloqueado.</Empty>}
      </Card>
      <BulkBar sel={sel} noun="personas"><Button size="sm" variant="primary" loading={bulkBusy} onClick={unblockMany}>Desbloquear</Button></BulkBar>
      {dialog}
    </>
  );
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function Blacklist() {
  return <RefsGate><BlacklistBody /></RefsGate>;
}
