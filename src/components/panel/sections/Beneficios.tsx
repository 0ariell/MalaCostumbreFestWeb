import { useConfirm, useConfirmDelete } from '@/components/ui/useConfirm';
import { BulkBar, runBulk, SelectAll, SelectBox, useSelection } from '../Bulk';
import { useCallback, useEffect, useState } from 'react';
import { benefits, benefitLink, describeBenefit, shareText, type Benefit, type BenefitKind } from '@/lib/data/supabase/benefits';
import { dateTime } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, EmptyState, Field, ListRow } from '@/components/ui/primitives';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { report, toast } from '@/components/ui/toast';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { PageHeader, RefsGate, useBaseDB } from './shared';
import { Icon } from '@/components/ui/Icon';
import { available } from '@/lib/domain/batches';
import { choiceLimit, optionNames, optionsOf, rulesOf } from '@/lib/domain/extras';
import { useLiveRefresh } from '@/lib/realtime/changes';

/**
 * Beneficios y premios (plan 14 · §6): regalar por link QR de entrada (cualquier tipo), saldo,
 * productos de la carta o descuentos. Cada link es de un solo uso; se puede anular si se filtra.
 */
const KINDS: { value: BenefitKind; label: string; hint: string }[] = [
  { value: 'entrada', label: 'Entrada', hint: 'Cualquier tipo: común, con consumición, VIP, mesa.' },
  { value: 'saldo', label: 'Saldo para la barra', hint: 'Se carga en el QR de su entrada.' },
  { value: 'producto', label: 'Producto de la carta', hint: 'Ej. una botella o 2 tragos.' },
  { value: 'descuento', label: 'Descuento en la barra', hint: '% o monto, en todo o en una categoría.' },
];

function BeneficiosBody() {
  const [list, setList] = useState<Benefit[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { const r = await benefits.list(); if (r.ok) { setList(r.value); setError(''); } else setError(r.error); }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['benefits', 'benefit_links', 'orders'], () => { void load(); }, 30_000);
  const hasAvailableLinks = (benefit: Benefit) => benefit.links.some((link) => !link.revoked && !link.redeemedAt);
  const active = list?.filter(hasAvailableLinks) ?? [];
  const history = list?.filter((benefit) => !hasAvailableLinks(benefit)) ?? [];
  return (
    <>
      <PageHeader title="Beneficios y premios" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <NewBenefit onCreated={load} />
        <div className="flex flex-col gap-4">
          {error && !list ? <ErrorState message={error} retry={load} />
            : !list ? <SkeletonGroup className="flex flex-col gap-3"><Skeleton className="h-32" /><Skeleton className="h-32" /></SkeletonGroup>
            : !list.length ? <EmptyState title="Todavía no regalaron nada">Creá un beneficio y mandá los links por Instagram o WhatsApp.</EmptyState>
            : <>
              {active.map((b) => <BenefitCard key={b.id} b={b} onChange={load} />)}
              {!active.length && <EmptyState title="No quedan beneficios activos">Podés consultar los links que ya se canjearon o anularon en el historial.</EmptyState>}
              {!!history.length && <details>
                <summary className="min-h-11 cursor-pointer py-3 font-semibold">Historial de beneficios ({history.length})</summary>
                <div className="grid gap-4">{history.map((b) => <BenefitCard key={b.id} b={b} onChange={load} />)}</div>
              </details>}
            </>}
        </div>
      </div>
    </>
  );
}

function NewBenefit({ onCreated }: { onCreated: () => void }) {
  const db = useBaseDB();
  const [f, setF] = useState({ title: '', kind: 'entrada' as BenefitKind, links: '5', ticketTypeId: '', batchId: '', quantity: '1', amount: 0, productId: '', pct: 0, category: '', claimUntil: '', message: '' });
  const [busy, setBusy] = useState(false);
  const types = db.ticketTypes.filter((t) => !t.archivedAt);
  const products = db.products.filter((p) => p.active);
  // Si la entrada tiene varias tandas se elige cuál regalar (p.ej. "PASS" sin consumo), aunque todavía no esté a la venta.
  const typeSel = types.find((t) => t.id === f.ticketTypeId);
  const tandas = db.batches.filter((b) => b.ticketTypeId === f.ticketTypeId).sort((a, b) => a.sortOrder - b.sortOrder);
  const creditOf = (b: (typeof tandas)[number]) => b.barCredit ?? typeSel?.barCredit ?? 0;
  const categories = [...new Set(products.map((p) => p.category))];
  // Los números se escriben libres (se puede borrar el 1 y poner 3) y se acotan recién al crear.
  const links = Math.max(1, Math.min(200, Math.floor(Number(f.links)) || 1));
  const quantity = Math.max(1, Math.min(50, Math.floor(Number(f.quantity)) || 1));
  // Cada link guarda su lugar al crearse (decisión 024): se avisa antes si no alcanza, y si hay algo para elegir no se puede regalar.
  const rules = f.kind === 'entrada' && typeSel ? rulesOf(typeSel) : [];
  const elige = rules.find((r) => optionsOf(db, r).length > 1);
  const lleva = rules.map((r) => optionNames(db, r)).filter(Boolean).join(' y ');
  const lugares = f.kind === 'entrada' && typeSel ? Math.min(tandas.filter((b) => !f.batchId || b.id === f.batchId).reduce((a, b) => a + available(b), 0), choiceLimit(db, typeSel)) : null;
  const faltan = lugares !== null && links * quantity > lugares;
  async function create() {
    setBusy(true);
    const r = await benefits.create({
      title: f.title, kind: f.kind, links, ticketTypeId: f.ticketTypeId || undefined, batchId: (f.kind === 'entrada' && tandas.length > 1 && f.batchId) || undefined, quantity,
      amount: f.amount || undefined, productId: f.productId || undefined, pct: f.pct || undefined, category: f.category || undefined, note: f.message.trim() || undefined,
      claimUntil: f.claimUntil ? new Date(f.claimUntil).toISOString() : undefined,
    });
    setBusy(false);
    if (r.ok) {
      const share = shareText(f.message, r.value.map(benefitLink));
      const n = `${r.value.length} ${r.value.length === 1 ? 'link creado' : 'links creados'}`;
      try { await navigator.clipboard.writeText(share.text); toast(r.value.length === 1 ? (f.message.trim() ? `${n} y copiado con el mensaje` : `${n} y copiado`) : `${n} y copiados, uno por párrafo${share.withoutMessage ? '. Copiando más de uno, el mensaje no se incluye' : ''}`); }
      catch { toast(`${n}. No pudimos copiarlos solos: buscalos en la lista de abajo.`); }
      setF({ ...f, title: '', message: '' });
      onCreated();
    } else report(r, '');
  }
  return (
    <Card as="section">
      <CardTitle>Nuevo beneficio</CardTitle>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Qué se regala">
        {KINDS.map((k) => (
          <button key={k.value} type="button" role="radio" aria-checked={f.kind === k.value} onClick={() => setF({ ...f, kind: k.value })}
            className={`flex min-h-14 cursor-pointer flex-col items-start justify-center rounded-[var(--radius-ctl)] border px-3 py-2 text-left ${f.kind === k.value ? 'border-chrome bg-chrome/10' : 'border-line-strong hover:bg-surface-2'}`}>
            <span className="text-[15px] font-semibold">{k.label}</span><span className="text-[13px] text-muted">{k.hint}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Nombre (para ustedes)" className="sm:col-span-2"><input id="bn-title" className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Sorteo historia 25/10" /></Field>
        {f.kind === 'entrada' && (
          <Field label="Entrada">
            <select id="bn-type" className="input" value={f.ticketTypeId} onChange={(e) => setF({ ...f, ticketTypeId: e.target.value, batchId: '' })}>
              <option value="">Elegí…</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active === false ? ' (oculta en la web)' : ''}{t.sellable === false ? ' (para regalar)' : ''}</option>)}
            </select>
          </Field>
        )}
        {f.kind === 'entrada' && tandas.length > 1 && (
          <Field label="Tanda" hint="Se puede regalar una tanda que todavía no está a la venta.">
            <select id="bn-batch" className="input" value={f.batchId} onChange={(e) => setF({ ...f, batchId: e.target.value })}>
              <option value="">La que esté a la venta</option>
              {tandas.map((b) => <option key={b.id} value={b.id}>{b.name} · {creditOf(b) > 0 ? `con $${creditOf(b).toLocaleString('es-AR')} de consumo` : 'sin consumo'}{b.sold + b.reserved >= b.quota ? ' (sin lugares)' : ''}</option>)}
            </select>
          </Field>
        )}
        {f.kind === 'producto' && (
          <Field label="Producto">
            <select id="bn-product" className="input" value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })}>
              <option value="">Elegí…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        {(f.kind === 'entrada' || f.kind === 'producto') && (
          <Field label="Cantidad por link"><input id="bn-qty" className="input num" type="number" inputMode="numeric" min={1} max={50} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value.replace(/\D/g, '').slice(0, 2) })} onBlur={() => setF((x) => ({ ...x, quantity: String(quantity) }))} /></Field>
        )}
        {f.kind === 'saldo' && <Field label="Saldo por link"><MoneyInput id="bn-amount" className="input num" value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} /></Field>}
        {f.kind === 'descuento' && (
          <>
            <Field label="Descuento %" hint="O poné un monto"><input id="bn-pct" className="input num" type="number" min={0} max={100} value={f.pct || ''} onChange={(e) => setF({ ...f, pct: Number(e.target.value) })} /></Field>
            <Field label="Monto de descuento"><MoneyInput id="bn-damount" className="input num" value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} /></Field>
            <Field label="Solo en (opcional)">
              <select id="bn-cat" className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                <option value="">Toda la carta</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="Mensaje para el cliente (opcional)" className="sm:col-span-2" hint="Va adelante del link al copiarlo. Si copiás más de un link, el mensaje no se incluye.">
          <textarea id="bn-message" className="input min-h-20 py-2" maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder="¡Felicitaciones! Este es el QR que ganaste" />
        </Field>
        <Field label="Cuántos links"><input id="bn-links" className="input num" type="number" inputMode="numeric" min={1} max={200} value={f.links} onChange={(e) => setF({ ...f, links: e.target.value.replace(/\D/g, '').slice(0, 3) })} onBlur={() => setF((x) => ({ ...x, links: String(links) }))} /></Field>
        <Field label="Se puede reclamar hasta (opcional)" clear={() => setF({ ...f, claimUntil: '' })}><input id="bn-until" className="input" type="datetime-local" value={f.claimUntil} onChange={(e) => setF({ ...f, claimUntil: e.target.value })} /></Field>
      </div>
      {lugares !== null && <p role="status" className={`mt-4 text-[14px] ${elige || faltan ? 'text-warn-ink' : 'text-muted'}`}>
        {elige ? `${typeSel!.name} lleva algo para elegir (${optionNames(db, elige)}): por ahora no se puede regalar por link.`
          : `${lleva ? `Incluye ${lleva}. ` : ''}${faltan ? `Pediste ${links * quantity} y quedan ${lugares}: bajá la cantidad o sumá cupo.` : `Guarda ${links * quantity} de los ${lugares} que quedan.`}`}
      </p>}
      <Button className="mt-4 w-full" variant="primary" size="lg" loading={busy} disabled={!!elige || faltan} onClick={create}>Crear y copiar links</Button>
      <p className="mt-2 text-[13px] text-muted">Cada link de entrada guarda su lugar desde que lo creás, así nadie se queda sin el suyo. Si lo anulás o se vence, el lugar vuelve a la venta. No suman a ninguna pública.</p>
    </Card>
  );
}

function BenefitCard({ b, onChange }: { b: Benefit; onChange: () => void }) {
  const { confirm, dialog } = useConfirm();
  const { confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const claimed = b.links.filter((l) => l.claimedBy).length;
  const redeemed = b.links.filter((l) => l.redeemedAt).length;
  const free = b.links.filter((l) => !l.claimedBy && !l.revoked && !l.redeemedAt);
  const copy = (text: string, msg: string) => { void navigator.clipboard?.writeText(text).then(() => toast(msg)).catch(() => undefined); };
  // Se eligen los que todavía se pueden anular o copiar (no anulados ni canjeados).
  const live = b.links.filter((l) => !l.revoked && !l.redeemedAt);
  const sel = useSelection(live.map((l) => l.id));
  const [bulkBusy, setBulkBusy] = useState(false);
  async function revokeMany() {
    const picked = live.filter((l) => sel.has(l.id));
    if (!await confirm({ title: `¿Anular ${picked.length} ${picked.length === 1 ? 'link' : 'links'}?`, text: 'Quien los tenga ya no va a poder reclamar el beneficio.', ok: 'Anular', danger: true })) return;
    setBulkBusy(true);
    const n = await runBulk(picked, (l) => benefits.revoke(l.id), (l) => l.token.slice(0, 8), 'Links anulados');
    setBulkBusy(false);
    if (n) { sel.clear(); onChange(); }
  }
  function copyMany() {
    const picked = live.filter((l) => sel.has(l.id) && !l.claimedBy);
    if (!picked.length) return toast('Los elegidos ya fueron reclamados: no hay links libres para copiar.', 'bad');
    copyLinks(picked.map((l) => benefitLink(l.token)));
  }
  // Borrar: solo si nadie reclamó ningún link. Si ya lo usaron, queda en el historial (se anulan los libres).
  const used = b.links.filter((l) => l.claimedBy || l.redeemedAt).length;
  const [deleting, setDeleting] = useState(false);
  async function remove() {
    if (!await confirmDelete({ what: 'el beneficio', detail: <><b className="text-ink">{b.title}</b> y {b.links.length === 1 ? 'su link' : `sus ${b.links.length} links`}: quien tenga uno ya no lo va a poder reclamar.</> })) return;
    setDeleting(true);
    const ok = report(await benefits.remove(b.id), `${b.title} borrado`);
    setDeleting(false);
    if (ok) onChange();
  }
  /** Uno solo: con el mensaje adelante. Varios: uno por párrafo y sin el mensaje (avisa). */
  function copyLinks(links: string[]) {
    const share = shareText(b.note, links);
    copy(share.text, links.length === 1 ? (b.note ? 'Link copiado con el mensaje' : 'Link copiado') : `${links.length} links copiados, uno por párrafo${share.withoutMessage ? '. Copiando más de uno, el mensaje no se incluye' : ''}`);
  }
  return (
    <Card>
      <CardTitle right={<Badge tone="vio">{claimed}/{b.links.length} reclamados · {redeemed} canjeados</Badge>}>{b.title}</CardTitle>
      <p className="text-[15px]">{describeBenefit(b)}</p>
      {b.note && <p className="mt-1 text-[14px]"><span className="text-muted">Mensaje:</span> “{b.note}”</p>}
      <p className="text-[13px] text-muted">Creado {dateTime(b.createdAt)}{b.claimUntil ? ` · se reclama hasta ${dateTime(b.claimUntil)}` : ''}</p>
      {free.length > 0 && <Button className="mt-3" size="sm" onClick={() => copyLinks(free.map((l) => benefitLink(l.token)))}>Copiar {free.length} {free.length === 1 ? 'link libre' : 'links libres'}</Button>}
      {free.length > 1 && b.note && <p className="mt-1.5 text-[13px] text-muted">Copiando más de uno, el mensaje no se incluye: para mandarlo, copiá cada link por separado.</p>}
      <details className="mt-3">
        <summary className="flex min-h-9 cursor-pointer list-none items-center text-[13px] text-muted hover:text-ink">Ver cada link</summary>
        <SelectAll sel={sel} noun="links" />
        {b.links.map((l) => (
          <ListRow key={l.id}>
            {live.length > 1 && (!l.revoked && !l.redeemedAt ? <SelectBox checked={sel.has(l.id)} onChange={() => sel.toggle(l.id)} label={`Seleccionar el link ${l.token.slice(0, 8)}`} /> : <span className="w-7 shrink-0" aria-hidden />)}
            <span className="code mr-auto min-w-0 truncate text-xs">{l.token}</span>
            <span className="flex items-center gap-2">
              {l.revoked ? <Badge tone="bad">Anulada</Badge> : l.redeemedAt ? <Badge tone="ok">Canjeado</Badge> : l.claimedBy ? <Badge tone="warn">Reclamado</Badge> : <Badge>Libre</Badge>}
              {!l.revoked && !l.claimedBy && !l.redeemedAt && <Button size="sm" variant="ghost" onClick={() => copyLinks([benefitLink(l.token)])}>Copiar</Button>}
              {!l.revoked && !l.redeemedAt && <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: '¿Anular este link?', text: 'Quien lo tenga ya no va a poder reclamar el beneficio.', ok: 'Anular', danger: true }) && report(await benefits.revoke(l.id), 'Link anulado')) onChange(); }}>Anular</Button>}
            </span>
          </ListRow>
        ))}
      </details>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3">
        <Button size="sm" variant="ghost" className={used ? '' : 'text-bad-ink'} disabled={used > 0} loading={deleting} onClick={() => void remove()}>
          <Icon name="trash" size={16} /> Borrar beneficio
        </Button>
        <span className="text-[13px] text-muted">{used ? `Ya ${used === 1 ? 'reclamaron 1 link' : `reclamaron ${used} links`}: queda en el historial. Anulá los libres para cerrarlo.` : 'Nadie lo reclamó todavía: se puede borrar.'}</span>
      </div>
      <BulkBar sel={sel} noun="links">
        <Button size="sm" variant="secondary" onClick={copyMany}>Copiar</Button>
        <Button size="sm" variant="danger" loading={bulkBusy} onClick={revokeMany}>Anular</Button>
      </BulkBar>
      {dialog}
      {deleteDialog}
    </Card>
  );
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function Beneficios() {
  return <RefsGate><BeneficiosBody /></RefsGate>;
}
