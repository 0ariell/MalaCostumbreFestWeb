import { useState, type SyntheticEvent } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { activeBatch, available, typesSorted } from '@/lib/domain/batches';
import { promoterCash } from '@/lib/domain/cash';
import { dateTime, money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Empty, Field, ListRow, Progress } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';

const EMPTY = { name: '', dni: '', email: '', quantity: 1 };

export default function Vender() {
  const db = useDB();
  const { user } = useSession();
  const types = typesSorted(db).filter((t) => activeBatch(db, t.id));
  const [typeId, setTypeId] = useState(types[0]?.id ?? '');
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const promoter = db.promoters.find((p) => p.userId === user!.id);
  const cash = promoterCash(db, user!.id);
  const type = db.ticketTypes.find((t) => t.id === typeId);
  const batch = type && activeBatch(db, type.id);
  const total = (batch?.price ?? 0) * f.quantity;
  const mine = db.orders.filter((o) => o.promoterId === user!.id && o.channel === 'efectivo').slice(-10).reverse();

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api.cashSale({ ticketTypeId: typeId, ...f });
    setBusy(false);
    if (report(res, `Listo: entrada a nombre de ${f.name.trim()}. La ve en "Mis entradas" ingresando con ${f.email.trim()}. Sumaste ${money(total)} a tu caja.`)) setF(EMPTY);
  }

  return (
    <>
      <PageHeader title="Registrar venta en efectivo" description="Elegí la entrada, escribí los datos del comprador y confirmá." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card as="section">
          <form onSubmit={submit} className="flex flex-col gap-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Field label="Entrada">
                <select id="vs-type" className="input" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                  {types.map((t) => { const b = activeBatch(db, t.id)!; return <option key={t.id} value={t.id}>{t.name} · {b.name} · {money(b.price)} (quedan {available(b)})</option>; })}
                </select>
              </Field>
              <Field label="Cantidad"><input id="vs-qty" className="input" type="number" min={1} max={type?.maxPerOrder ?? 1} value={f.quantity} onChange={(e) => setF({ ...f, quantity: Math.max(1, Number(e.target.value) || 1) })} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre y apellido del comprador"><input id="vs-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Bruno Sánchez" /></Field>
              <Field label="DNI"><input id="vs-dni" className="input" required inputMode="numeric" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} placeholder="40.123.456" /></Field>
            </div>
            <Field label="Mail" hint="Con este mail ve la entrada (y su QR) en Mis entradas. Si no tiene cuenta, la ve apenas se registra."><input id="vs-email" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="bruno@mail.com" /></Field>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div><div className="text-xs text-muted">Total a cobrar</div><div className="num text-2xl font-semibold">{money(total)}</div></div>
              <Button type="submit" variant="primary" loading={busy} disabled={!batch}>Confirmar venta y crear entrada</Button>
            </div>
          </form>
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <CardTitle>Tu caja</CardTitle>
            <div className="num text-xl font-semibold">{money(cash.owed)} <span className="text-sm text-faint">/ {money(promoter?.cashLimit ?? 0)}</span></div>
            <div className="mt-2"><Progress value={cash.owed + total} max={promoter?.cashLimit ?? 1} tone={cash.owed + total > (promoter?.cashLimit ?? 0) ? 'bad' : 'vio'} /></div>
            <p className="mt-2 text-xs text-muted">La barra incluye esta venta. Si pasás el tope, rendile a tu organizador primero.</p>
          </Card>
          <Card>
            <CardTitle>Tus últimas ventas en efectivo</CardTitle>
            {mine.length ? mine.map((o) => (
              <ListRow key={o.id}>
                <span className="min-w-0 truncate">{o.buyerName} <span className="text-faint">· {o.items[0]!.quantity}× {db.ticketTypes.find((t) => t.id === o.items[0]!.ticketTypeId)?.name}</span></span>
                <span className="text-right"><span className="num block">{money(o.total)}</span><span className="num text-[11px] text-faint">{dateTime(o.createdAt)}</span></span>
              </ListRow>
            )) : <Empty>Todavía no vendiste en efectivo.</Empty>}
          </Card>
        </div>
      </div>
    </>
  );
}
