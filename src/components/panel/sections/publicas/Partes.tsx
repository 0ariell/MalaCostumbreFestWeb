import { useEffect, useState } from 'react';
import { api } from '@/lib/data';
import { sales, type Board, type BoardRow, type Goal } from '@/lib/data/supabase/sales';
import { catalog } from '@/lib/data/supabase/catalog';
import type { DB, Profile } from '@/lib/domain/types';
import { money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Choice, Field, ListBox, ListRow, Modal, SectionLabel, Switch } from '@/components/ui/primitives';
import { ErrorState } from '@/components/ui/DataState';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { report, toast } from '@/components/ui/toast';
import { Icon } from '@/components/ui/Icon';
import { benefitLink } from '@/lib/data/supabase/benefits';
import { LoadingState } from '@/components/ui/LoadingState';
import { BulkBar, runBulk, SelectAll, SelectBox, useSelection } from '../../Bulk';
import { useConfirmDelete } from '@/components/ui/useConfirm';

/** Configuración de objetivos: la lista, el alta y las dos reglas. Abierta si todavía no hay ninguno. */
export function GoalsSettings({ db, goals, board, onChange }: { db: DB; goals: Goal[] | null; board: Board; onChange: () => void }) {
  const [f, setF] = useState({ minCount: 10, reward: 20000, promoterId: '', rewardTicketTypeId: '', rewardQuantity: 1 });
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Record<string, string> | null>(null);
  const name = (id: string | null) => (id ? board.rows.find((r) => r.promoterId === id)?.name ?? db.profiles.find((p) => p.id === id)?.name ?? 'Pública' : 'Todas');
  const promoters = board.rows;

  async function add() {
    if (f.minCount < 1 || f.reward < 0) { report({ ok: false, error: 'Revisá la cantidad y el monto.' }, ''); return; }
    setBusy(true);
    const r = await sales.addGoal(f.minCount, f.reward, f.promoterId || null, f.rewardTicketTypeId || undefined, f.rewardQuantity);
    setBusy(false);
    if (report(r, 'Objetivo agregado')) onChange();
  }
  const [toggling, setToggling] = useState<string | null>(null);
  async function toggle(g: Goal) {
    setToggling(g.id);
    const r = await sales.setGoalActive(g.id, !g.active);
    setToggling(null);
    if (report(r, g.active ? 'Objetivo pausado' : 'Objetivo activo')) onChange();
  }
  async function setSetting() {
    if (!pending || busy) return;
    setBusy(true);
    if (report(await api.updateSettings(pending), 'Guardado')) { setPending(null); onChange(); }
    setBusy(false);
  }
  // Borrar un objetivo: solo si nadie lo ganó (si no, el servidor se niega y se pausa con el interruptor).
  const { confirmDelete, dialog } = useConfirmDelete();
  async function remove(g: Goal) {
    if (!await confirmDelete({ what: 'el objetivo', detail: <>Vender <b className="text-ink">{g.minCount}</b> entradas ({name(g.promoterId)}). Si alguna pública ya lo ganó, no se puede borrar: pausalo.</> })) return;
    setToggling(g.id);
    const r = await sales.deleteGoal(g.id);
    setToggling(null);
    if (report(r, 'Objetivo borrado')) onChange();
  }

  return (
    <section aria-labelledby="configurar-objetivos-t" id="configurar-objetivos" className="scroll-mt-20">
      <SectionLabel id="configurar-objetivos-t">Configurar objetivos</SectionLabel>
      <div className="grid gap-6 rounded-[var(--radius-box)] border border-line bg-surface p-4 sm:p-5 lg:grid-cols-2">
        <div>
          <h3 className="text-[15px] font-semibold">Objetivos cargados</h3>
          {goals === null ? <LoadingState label="Cargando objetivos…" /> : !goals.length ? <p className="mt-2 text-sm text-muted">Ninguno todavía.</p> : (
            <div className="mt-1">
              {goals.map((g) => (
                <ListRow key={g.id}>
                  <span className={g.active ? '' : 'text-faint line-through'}><b className="num">{g.minCount}</b> entradas{g.rewardTicketTypeId ? ' (cada promo cuenta 2)' : ''} → <b className="num">{g.reward>0 ? money(g.reward) : ''}{g.reward>0 && g.rewardTicketTypeId ? ' + ' : ''}{g.rewardTicketTypeId ? `${g.rewardQuantity??1} × ${db.ticketTypes.find((t) => t.id===g.rewardTicketTypeId)?.name??'Mesa o entrada'}` : ''}</b> <span className="text-[13px] text-muted">· {name(g.promoterId)}</span></span>
                  <span className="flex items-center gap-1">
                    <Switch checked={g.active} busy={toggling === g.id} onChange={() => toggle(g)} label={`Objetivo de ${g.minCount} entradas (${name(g.promoterId)})`} on="Activo" off="Pausado" />
                    <button type="button" className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-bad-ink disabled:cursor-not-allowed" disabled={toggling === g.id} onClick={() => void remove(g)} aria-label={`Borrar el objetivo de ${g.minCount} entradas (${name(g.promoterId)})`} title="Borrar objetivo"><Icon name="trash" size={18} /></button>
                  </span>
                </ListRow>
              ))}
            </div>
          )}
          <h3 className="mt-5 text-[15px] font-semibold">Nuevo objetivo</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <Field label="Al vender"><input id="goal-min" className="input num" type="number" inputMode="numeric" min={1} value={f.minCount} onChange={(e) => setF({ ...f, minCount: Number(e.target.value) })} /></Field>
            <Field label="Premio en dinero ($)"><MoneyInput id="goal-reward" className="input num" value={f.reward} onChange={(e) => setF({ ...f, reward: Number(e.target.value) })} /></Field>
            <Field label="Para">
              <select id="goal-who" className="input" value={f.promoterId} onChange={(e) => setF({ ...f, promoterId: e.target.value })}>
                <option value="">Todas</option>
                {promoters.map((p) => <option key={p.promoterId} value={p.promoterId}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Entrada o mesa de premio" className="sm:col-span-2"><select className="input" value={f.rewardTicketTypeId} onChange={(e) => setF({...f,rewardTicketTypeId:e.target.value})}><option value="">Sin premio de producto</option>{db.ticketTypes.filter((t) => !t.archivedAt).map((t) => <option key={t.id} value={t.id}>{t.name}{t.active===false ? ' · Oculta en la web' : ''}</option>)}</select></Field>
            {f.rewardTicketTypeId && <Field label="Unidades de premio"><input className="input num" type="number" min={1} max={100} value={f.rewardQuantity} onChange={(e) => setF({...f,rewardQuantity:Number(e.target.value)})} /></Field>}
          </div>
          <Button className="mt-3" variant="primary" loading={busy} onClick={add}>Agregar objetivo</Button>
        </div>
        <details className="group rounded-[var(--radius-ctl)] border border-line-strong p-3" open={!goals?.length}>
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between font-semibold">
            Reglas de liquidación en dinero
            <span className="text-muted transition-transform group-open:rotate-90">›</span>
          </summary>
          <div className="mt-3 flex flex-col gap-4">
            <Field label="Con varios objetivos" hint="Ej. llegó a 25: ¿cobra solo el de 25 o el de 10 + el de 25?">
              <select id="goal-mode" className="input" value={board.mode} disabled={busy} onChange={(e) => setPending({ goalMode: e.target.value })}>
                <option value="mayor">Se paga el más alto alcanzado</option><option value="acumulado">Se suman todos los alcanzados</option>
              </select>
            </Field>
            <Field label="Para cobrar cuentan" hint="Ingresadas evita compras falsas para inflar.">
              <select id="goal-basis" className="input" value={board.basis} disabled={busy} onChange={(e) => setPending({ goalBasis: e.target.value })}>
                <option value="pagadas">Las entradas pagadas</option><option value="ingresadas">Solo las que ingresaron</option>
              </select>
            </Field>
          </div>
        </details>
      </div>
      {dialog}
      <Modal open={!!pending} busy={busy} onClose={() => setPending(null)} title="Cambiar reglas de objetivos">
        <p className="text-sm text-muted">{pending?.goalMode ? 'Vas a cambiar si se paga el objetivo más alto o la suma de todos.' : 'Vas a cambiar si cuentan las entradas pagadas o solo las ingresadas.'} Esto recalcula los objetivos y cambia lo que se le debe a todas las públicas, también por las ventas anteriores.</p>
        <Button variant="primary" loading={busy} onClick={setSetting}>Confirmar cambio</Button>
        <Button disabled={busy} onClick={() => setPending(null)}>Cancelar</Button>
      </Modal>
    </section>
  );
}
export function PayModal({ row, onClose, onDone, reload }: { row: BoardRow | null; onClose: () => void; onDone: () => void; reload: () => Promise<Board | null> }) {
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [how, setHow] = useState<'plata' | 'consumo'>('plata');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  // Si un pago no se pudo confirmar, la liquidación se vuelve a leer antes de dejar registrar otro (evita pagar dos veces).
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  useEffect(() => { setAmount(row?.owed ?? 0); setNote(''); setHow('plata'); setLink(null); setNeedsRefresh(false); setRefreshError(''); setOwedNow(null); }, [row?.promoterId]);
  // Tras un pago sin confirmar: se relee lo que se debe y el monto queda en 0, para que el dueño revise si el pago
  // anterior entró antes de registrar otro (si no, podría pagar el resto de la deuda creyendo que reintenta).
  const [owedNow, setOwedNow] = useState<number | null>(null);
  async function refreshBoard() {
    setBusy(true);
    try {
      const fresh = await reload();
      setNeedsRefresh(!fresh);
      setRefreshError(fresh ? '' : 'No pudimos actualizar la liquidación. Reintentá antes de registrar otro pago.');
      if (fresh) { setOwedNow(fresh.rows.find((r) => r.promoterId === row?.promoterId)?.owed ?? 0); setAmount(0); }
    } catch {
      setNeedsRefresh(true);
      setRefreshError('No pudimos actualizar la liquidación. Reintentá antes de registrar otro pago.');
    } finally { setBusy(false); }
  }
  async function save() {
    if (!row || busy || needsRefresh) return;
    if (amount <= 0) { report({ ok: false, error: how === 'consumo' ? 'Poné cuánto le cargás de consumo.' : 'Poné cuánto le pagaste.' }, ''); return; }
    if (amount > (row.owed ?? 0)) { report({ ok: false, error: `No podés pagar más de lo que se le debe (${money(row.owed ?? 0)}).` }, ''); return; }
    setBusy(true);
    const unknown = () => ({ ok: false as const, error: 'No pudimos confirmar el pago. Actualizamos la liquidación antes de reintentar.' });
    if (how === 'consumo') {
      const r = await sales.payPromoterCredit(row.promoterId, amount, note).catch(unknown);
      if (!r.ok) { report(r, ''); setNeedsRefresh(true); await refreshBoard(); return; }
      setBusy(false); setOwedNow(null);
      toast(`${money(amount)} de consumo para ${row.name}`);
      setLink(benefitLink(r.value.token));
      return;
    }
    const r = await sales.payPromoter(row.promoterId, amount, note).catch(unknown);
    setOwedNow(null);
    if (report(r, `Pago a ${row.name} registrado`)) { setBusy(false); onDone(); }
    else { setNeedsRefresh(true); await refreshBoard(); }
  }
  if (link) return (
    <Modal open={!!row} onClose={onDone} title={`Consumo para ${row?.name ?? ''}`}>
      <p className="text-[15px]">Listo: <b>{money(amount)}</b> de consumo quedaron a su nombre y se descontaron de lo que se le debe.</p>
      <p className="text-sm text-muted">Le aparece en su cuenta, en <b>Mis beneficios</b>. Al tocar "Canjear" se le carga en el QR de su entrada y lo gasta en la barra como cualquier saldo. Si querés, mandale este link:</p>
      <Field label="Link del consumo"><input className="input" readOnly value={link} onFocus={(e) => e.target.select()} /></Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => { void navigator.clipboard?.writeText(link); toast('Link copiado'); }}><Icon name="copy" size={16} /> Copiar link</Button>
        <Button variant="secondary" onClick={onDone}>Listo</Button>
      </div>
    </Modal>
  );
  return (
    <Modal open={!!row} busy={busy} onClose={onClose} title={`Pagar a ${row?.name ?? ''}`}>
      <p className="text-sm text-muted">Se le debe {money(row?.owed ?? 0)}. No se puede registrar más de eso. Queda en la liquidación y en la auditoría, y no se puede borrar.</p>
      <Choice name="pay-how" label="¿Cómo le pagás?" value={how} onChange={setHow}
        options={[
          { value: 'plata', label: 'Plata', detail: 'Transferencia o efectivo.' },
          { value: 'consumo', label: 'Consumo en la barra', detail: 'Se le carga como saldo en el QR de su entrada.' },
        ]} />
      <Field label={how === 'consumo' ? 'Consumo a cargar' : 'Monto pagado'}><MoneyInput id="pay-amount" className="input num" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></Field>
      <Field label="Nota (opcional)"><input id="pay-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={how === 'consumo' ? 'Ej. comisión de mesas' : 'Transferencia, efectivo…'} /></Field>
      <p role="status" className="text-sm text-muted">{busy ? 'Guardando o actualizando la liquidación… No cierres esta ventana.' : ''}</p>
      {refreshError && <ErrorState message={refreshError} retry={refreshBoard} />}
      {owedNow !== null && !refreshError && <p role="alert" className="text-sm text-warn-ink">El pago anterior no se pudo confirmar. Ahora se le debe {money(owedNow)}: revisá si ese pago ya entró antes de registrar otro.</p>}
      <Button variant="primary" disabled={needsRefresh || (row?.owed ?? 0) <= 0} loading={busy} onClick={save}>{how === 'consumo' ? `Cargar ${money(amount || 0)} de consumo` : 'Registrar pago'}</Button>
    </Modal>
  );
}
/** Permisos de venta: el owner habilita/deshabilita cada pública individualmente. */
export function SalesPermissions({ db, board }: { db: DB; board: Board }) {
  const [saving, setSaving] = useState<string | null>(null);
  const promoters = db.promoters.map((p) => ({ ...p, profile: db.profiles.find((x: Profile) => x.id === p.userId) }));
  const [confirming, setConfirming] = useState<{ promoterId: string; name: string; enabled: boolean } | null>(null);
  const known = board.rows.filter((r) => promoters.some((x) => x.userId === r.promoterId));
  const sel = useSelection(known.map((r) => r.promoterId));
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkOff, setBulkOff] = useState(false);
  const nameOf = (id: string) => board.rows.find((r) => r.promoterId === id)?.name ?? 'Pública';
  async function bulk(enabled: boolean) {
    setBulkBusy(true); setBulkOff(false);
    const n = await runBulk(sel.list, (id) => catalog.setPromoterSales(id, enabled), nameOf, enabled ? 'Ventas habilitadas' : 'Ventas deshabilitadas');
    setBulkBusy(false);
    if (n) sel.clear();
  }

  async function toggle(promoterId: string, enabled: boolean) {
    const p = promoters.find((x) => x.userId === promoterId);
    if (!p) return;
    if (!enabled) {
      setConfirming({ promoterId, name: p.profile?.name ?? p.code, enabled: false });
      return;
    }
    setSaving(promoterId);
    const r = await catalog.setPromoterSales(promoterId, true);
    setSaving(null);
    report(r, `Ventas habilitadas para ${p.profile?.name ?? p.code}`);
  }

  async function confirmDisable() {
    if (!confirming) return;
    setSaving(confirming.promoterId);
    const r = await catalog.setPromoterSales(confirming.promoterId, false);
    setSaving(null);
    setConfirming(null);
    report(r, `Ventas deshabilitadas para ${confirming.name}`);
  }

  return (
    <section aria-labelledby="permisos-venta">
      <SectionLabel id="permisos-venta">Permisos de venta</SectionLabel>
      <p className="mt-1 mb-4 text-[13px] text-muted">Decisión individual: quién puede generar links y vender entradas, mesas y vouchers. Las públicas deshabilitadas siguen viendo su historial pero no pueden crear ventas nuevas.</p>
      <ListBox>
        <SelectAll sel={sel} noun="públicas" />
        {board.rows.map((r) => {
          const p = promoters.find((x) => x.userId === r.promoterId);
          const canSell = p ? p.canSell : null;
          const busy = saving === r.promoterId;
          return (
            <ListRow key={r.promoterId}>
              {canSell !== null && known.length > 1 && <SelectBox checked={sel.has(r.promoterId)} onChange={() => sel.toggle(r.promoterId)} label={`Seleccionar a ${r.name}`} />}
              <span className="mr-auto min-w-0">
                <b className="block truncate">{r.name}</b>
                {canSell === null && <span className="text-faint">Sin datos</span>}
              </span>
              {canSell !== null && (
                <Switch checked={canSell} busy={busy} onChange={(v) => toggle(r.promoterId, v)}
                  label={`Ventas de ${r.name}`} on="Habilitada" off="Deshabilitada" />
              )}
            </ListRow>
          );
        })}
      </ListBox>
      <BulkBar sel={sel} noun="públicas">
        <Button size="sm" variant="primary" loading={bulkBusy} onClick={() => bulk(true)}>Habilitar ventas</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => setBulkOff(true)}>Deshabilitar ventas</Button>
      </BulkBar>
      <Modal open={bulkOff} onClose={() => setBulkOff(false)} title={`Deshabilitar ventas de ${sel.count}`}>
        <p className="text-sm text-muted">{sel.list.map(nameOf).join(', ')}. Sus links dejan de permitir compras nuevas. El historial, los pagos y las comisiones se conservan, y al volver a habilitarlas recuperan el mismo link.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="ghost" onClick={() => setBulkOff(false)}>Cancelar</Button>
          <Button variant="primary" loading={bulkBusy} onClick={() => bulk(false)}>Confirmar deshabilitación</Button>
        </div>
      </Modal>
      {confirming && (
        <Modal open onClose={() => setConfirming(null)} title={`Deshabilitar ventas de ${confirming.name}`}>
          <p className="text-sm text-muted">Cuando deshabilites, los links que ya compartió dejarán de permitir nuevas compras atribuidas a ella. Su historial, pagos y comisiones se conservan. Al volver a habilitarla, recupera el mismo link y código.</p>
          <div className="mt-4 flex gap-2">
            <Button variant="ghost" onClick={() => setConfirming(null)}>Cancelar</Button>
            <Button variant="primary" onClick={confirmDisable}>Confirmar deshabilitación</Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
