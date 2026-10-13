import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import { batchesOf, batchState, typesSorted } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import type { Batch, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, EmptyState, Field, TableWrap } from '@/components/ui/primitives';
import { LinkButton } from '@/components/ui/Button';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';

export default function Entradas() {
  const db = useDB();
  return (
    <>
      <PageHeader title="Precios y entradas" description="Cambiá precios y controlá cuántas entradas quedan disponibles." />
      <p className="-mt-2 mb-4 max-w-[70ch] text-sm text-muted">
        Cada tipo de entrada tiene tandas con precio y cupo. Cuando una tanda se agota pasa sola a la siguiente. Los cambios de precio aplican a las compras nuevas y quedan en la auditoría.
      </p>
      <div className="flex flex-col gap-4">
        {db.ticketTypes.length === 0 && (
          <EmptyState title="Todavía no hay entradas cargadas" action={<LinkButton href="/panel/estado">Ver qué falta</LinkButton>}>
            Acá van los tipos de entrada (General, Entrada + Barra, VIP, Mesa) con sus tandas, precios y cupos. Es el paso 3 de la puesta en marcha.
          </EmptyState>
        )}
        {typesSorted(db).map((t) => <TypeCard key={t.id} type={t} batches={batchesOf(db, t.id)} />)}
      </div>
    </>
  );
}

function TypeCard({ type, batches }: { type: TicketType; batches: Batch[] }) {
  const db = useDB();
  const [f, setF] = useState({ name: type.name, description: type.description, barCredit: type.barCredit, maxPerOrder: type.maxPerOrder });
  const dirty = f.name !== type.name || f.description !== type.description || f.barCredit !== type.barCredit || f.maxPerOrder !== type.maxPerOrder;
  return (
    <Card>
      <div className="mb-4 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))]">
        <Field label="Nombre"><input id={`tt-name-${type.id}`} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Dinero incluido para consumir en la barra"><input id={`tt-credit-${type.id}`} className="input num" type="number" min={0} step={1000} value={f.barCredit} onChange={(e) => setF({ ...f, barCredit: Number(e.target.value) })} /></Field>
        <Field label="Máximo de entradas por compra"><input id={`tt-max-${type.id}`} className="input num" type="number" min={1} value={f.maxPerOrder} onChange={(e) => setF({ ...f, maxPerOrder: Number(e.target.value) })} /></Field>
        <Field label="Personas por unidad" hint={type.peoplePerUnit > 1 ? 'Mesa: cada invitado recibe su QR' : undefined}><input className="input num" value={type.peoplePerUnit} disabled /></Field>
      </div>
      <Field label="Descripción en la web"><input id={`tt-desc-${type.id}`} className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      {dirty && <div className="mt-3"><Button size="sm" variant="primary" onClick={async () => report(await api.updateTicketType(type.id, f), 'Tipo de entrada actualizado')}>Guardar cambios</Button></div>}
      <div className="mt-5">
        <TableWrap>
          <thead><tr><th>Tanda</th><th>Estado</th><th>Precio</th><th>Cantidad disponible</th><th className="text-right">Vendidas</th><th className="text-right">Recaudado</th><th /></tr></thead>
          <tbody>{batches.map((b) => <BatchRow key={b.id} batch={b} state={batchState(db, b)} />)}</tbody>
        </TableWrap>
      </div>
    </Card>
  );
}

function BatchRow({ batch, state }: { batch: Batch; state: ReturnType<typeof batchState> }) {
  const [price, setPrice] = useState(batch.price);
  const [quota, setQuota] = useState(batch.quota);
  const dirty = price !== batch.price || quota !== batch.quota;
  const tone = state === 'activa' ? 'ok' : state === 'agotada' ? 'bad' : 'neutral';
  return (
    <tr>
      <td>{batch.name}</td>
      <td><Badge tone={tone}>{state === 'activa' ? 'Activa' : state === 'agotada' ? 'Agotada' : state === 'proxima' ? 'Próxima' : 'Cerrada'}</Badge></td>
      <td><input aria-label={`Precio ${batch.name}`} id={`bp-${batch.id}`} className="input num w-32 py-1.5" type="number" min={1} step={500} value={price} onChange={(e) => setPrice(Number(e.target.value))} /></td>
      <td><input aria-label={`Cantidad disponible ${batch.name}`} id={`bq-${batch.id}`} className="input num w-24 py-1.5" type="number" min={batch.sold} value={quota} onChange={(e) => setQuota(Number(e.target.value))} /></td>
      <td className="num text-right">{batch.sold}{batch.reserved > 0 && <span className="text-xs text-faint"> (+{batch.reserved} reservadas)</span>}</td>
      <td className="num text-right text-muted">{money(batch.sold * batch.price)}</td>
      <td className="text-right">{dirty && <Button size="sm" variant="primary" onClick={async () => report(await api.updateBatch(batch.id, { price, quota }), `${batch.name} actualizada`)}>Guardar</Button>}</td>
    </tr>
  );
}
