import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import { promoterRows } from '@/lib/domain/reports';
import { money } from '@/lib/domain/money';
import type { CommissionRule } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Field, TableWrap, EmptyState } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { RemoteChangeNotice, useDraft, useLastChange } from '../useDraft';
import { ConfirmButton } from '../ConfirmButton';

const blank = (eventId: string): CommissionRule => ({
  id: `cr-${Date.now().toString(36)}`, eventId, name: 'Nueva regla', beneficiary: 'rrpp', calc: 'porcentaje',
  tiers: [{ from: 0, value: 10 }], appliesTo: 'ambas', requiresCheckIn: false, active: true,
});

export default function Comisiones() {
  const db = useDB();
  const [draft, setDraft] = useState<CommissionRule | null>(null);
  const rows = promoterRows(db);
  return (
    <>
      <PageHeader title="Comisiones" description="Cuánto cobra cada pública u organizador por cada entrada que vende.">
        <Button size="sm" variant="primary" onClick={() => setDraft(blank(db.event.id))}>Nueva regla</Button>
      </PageHeader>
      <p className="-mt-2 mb-4 max-w-[75ch] text-sm text-muted">
        Para cada venta se usa la regla más específica: la de una pública gana sobre la de un tipo de entrada, que gana sobre la general. El escalón alcanzado se aplica a todas las ventas de esa persona. Todo se recalcula en vivo hasta que se liquida.
      </p>
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-3">
          {draft && !db.rules.some((r) => r.id === draft.id) && <RuleEditor rule={draft} onDone={() => setDraft(null)} />}
          {!draft && db.rules.length === 0 && (
            <EmptyState title="Todavía no hay comisiones" action={<Button variant="primary" onClick={() => setDraft(blank(db.event.id))}>Crear la primera regla</Button>}>
              Empezá por una regla general (por ejemplo, 10% de cada entrada). Después podés hacer reglas especiales para una pública o un tipo de entrada.
            </EmptyState>
          )}
          {db.rules.map((r) => <RuleEditor key={r.id} rule={r} />)}
        </div>
        <Card className="h-fit">
          <CardTitle>Cuánto cobraría cada pública hoy</CardTitle>
          <TableWrap>
            <thead><tr><th>Pública</th><th className="text-right">Vendidas</th><th className="text-right">Recaudación</th><th className="text-right">Comisión</th></tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.userId}><td>{r.name}</td><td className="num text-right">{r.people}</td><td className="num text-right">{money(r.revenue)}</td><td className="num text-right">{money(r.commission)}</td></tr>)}
            </tbody>
          </TableWrap>
        </Card>
      </div>
    </>
  );
}

function RuleEditor({ rule, onDone }: { rule: CommissionRule; onDone?: () => void }) {
  const db = useDB();
  const d = useDraft(rule as unknown as Record<string, unknown>);
  const r = d.draft as unknown as CommissionRule;
  const last = useLastChange(rule.id);
  const [busy, setBusy] = useState(false);
  const dirty = d.dirty || !!onDone;
  const set = (patch: Partial<CommissionRule>) => d.set(patch as Record<string, unknown>);
  const unit = r.calc === 'porcentaje' ? '%' : '$';

  return (
    <Card>
      {d.remote && <RemoteChangeNotice who={last?.who} onDiscard={d.discard} />}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <input aria-label="Nombre de la regla" id={`rn-${r.id}`} className="input max-w-xs font-semibold" value={r.name} onChange={(e) => set({ name: e.target.value })} />
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" className="accent-violet" checked={r.active} onChange={(e) => set({ active: e.target.checked })} /> Activa</label>
      </div>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))]">
        <Field label="Para">
          <select className="input" value={r.beneficiary} onChange={(e) => set({ beneficiary: e.target.value as CommissionRule['beneficiary'] })}>
            <option value="rrpp">Públicas</option><option value="organizador">Organizadores (sobre su equipo)</option>
          </select>
        </Field>
        <Field label="Aplica a">
          <select className="input" value={r.ticketTypeId ?? ''} onChange={(e) => set({ ticketTypeId: e.target.value || undefined })}>
            <option value="">Todas las entradas</option>
            {db.ticketTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Solo para">
          <select className="input" value={r.promoterId ?? ''} onChange={(e) => set({ promoterId: e.target.value || undefined })}>
            <option value="">Todas las públicas</option>
            {db.promoters.map((p) => <option key={p.userId} value={p.userId}>{db.profiles.find((x) => x.id === p.userId)?.name}</option>)}
          </select>
        </Field>
        <Field label="Cálculo">
          <select className="input" value={r.calc} onChange={(e) => set({ calc: e.target.value as CommissionRule['calc'] })}>
            <option value="porcentaje">Porcentaje de la venta</option><option value="fijo_por_entrada">Monto fijo por entrada</option>
          </select>
        </Field>
        <Field label="Canal">
          <select className="input" value={r.appliesTo} onChange={(e) => set({ appliesTo: e.target.value as CommissionRule['appliesTo'] })}>
            <option value="ambas">Online y efectivo</option><option value="online">Solo online</option><option value="efectivo">Solo efectivo</option>
          </select>
        </Field>
      </div>
      <div className="mt-4">
        <div className="mb-2 text-[13px] text-muted">Cambios de comisión por cantidad vendida</div>
        <div className="flex flex-col gap-2">
          {r.tiers.map((t, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted">Desde</span>
              <input aria-label="Desde" className="input num w-20 py-1.5" type="number" min={0} value={t.from} disabled={i === 0} onChange={(e) => set({ tiers: r.tiers.map((x, j) => (j === i ? { ...x, from: Number(e.target.value) } : x)) })} />
              <span className="text-muted">entradas →</span>
              <input aria-label="Valor" className="input num w-28 py-1.5" type="number" min={0} step={r.calc === 'porcentaje' ? 0.5 : 500} value={t.value} onChange={(e) => set({ tiers: r.tiers.map((x, j) => (j === i ? { ...x, value: Number(e.target.value) } : x)) })} />
              <span className="text-muted">{unit}</span>
              {i > 0 && <Button size="sm" variant="ghost" onClick={() => set({ tiers: r.tiers.filter((_, j) => j !== i) })}>Quitar</Button>}
            </div>
          ))}
        </div>
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => set({ tiers: [...r.tiers, { from: (r.tiers[r.tiers.length - 1]?.from ?? 0) + 30, value: (r.tiers[r.tiers.length - 1]?.value ?? 0) + 2 }] })}>+ Agregar escalón</Button>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm text-muted"><input type="checkbox" className="accent-violet" checked={r.requiresCheckIn} onChange={(e) => set({ requiresCheckIn: e.target.checked })} /> Solo comisionan las entradas que efectivamente ingresaron</label>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap gap-1.5">{r.tiers.map((t) => <Badge key={t.from} tone="vio">{r.calc === 'porcentaje' ? `${t.value}%` : money(t.value)} desde {t.from}</Badge>)}</div>
        {!dirty && !onDone && <ConfirmButton label="Borrar regla" confirm="¿Borrar la regla?" onConfirm={async () => report(await api.deleteRule(rule.id), 'Regla borrada')} />}
        {dirty && (
          <span className="flex gap-2">
            {onDone && <Button size="sm" variant="ghost" onClick={onDone}>Cancelar</Button>}
            <Button size="sm" variant="primary" loading={busy} onClick={async () => { setBusy(true); const ok = report(await api.saveRule(r), 'Regla guardada. Comisiones recalculadas.'); setBusy(false); if (ok) { d.saved(); onDone?.(); } }}>Guardar</Button>
          </span>
        )}
      </div>
    </Card>
  );
}
