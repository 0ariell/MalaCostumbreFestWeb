import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Field } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/useConfirm';
import { remoteStore } from '@/lib/data/supabase/store';
import { invalidate } from '@/lib/data/query';
import { venues, type Venue } from '@/lib/data/supabase/venues';
import { useBaseDB } from './shared';

/** Qué trae un lugar guardado, en palabras. */
export function venueSummary(v: Venue): string {
  const parts = [`${v.types} ${v.types === 1 ? 'entrada' : 'entradas'}`];
  if (v.mesas) parts.push(`${v.mesas} ${v.mesas === 1 ? 'mesa' : 'mesas'}`);
  if (v.plan) parts.push('plano');
  if (v.capacity) parts.push(`aforo ${v.capacity}`);
  return parts.join(' · ');
}

/**
 * Lugares guardados (F6.4), en Datos del evento y solo para dueños: guardar el lugar de esta fecha (entradas, tandas,
 * precios, cupos y plano) para la próxima vez, cargar uno si la fecha todavía no tiene entradas, y borrar los que ya no van.
 */
export function LugarCard() {
  const db = useBaseDB();
  const { confirm, dialog } = useConfirm();
  const [list, setList] = useState<Venue[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState(db.event.venue || '');
  const [busy, setBusy] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const activeTypes = db.ticketTypes.filter((t) => !t.archivedAt).length;

  const load = async () => {
    const r = await venues.list();
    if (r.ok) { setList(r.value); setLoadError(''); } else setLoadError(r.error);
  };
  useEffect(() => { void load(); }, []);

  async function save() {
    const same = list?.find((v) => v.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (same && !(await confirm({ title: `¿Actualizar "${same.name}"?`, text: 'Ya hay un lugar guardado con ese nombre. Se reemplaza por las entradas, precios y plano de esta fecha.', ok: 'Actualizar' }))) return;
    setBusy('save');
    const r = await venues.save(db.event.id, name);
    report(r, same ? 'Lugar actualizado' : 'Lugar guardado');
    if (r.ok) await load();
    setBusy(null);
  }

  async function apply() {
    const v = list?.find((x) => x.id === pick);
    if (!v) return;
    setBusy('apply');
    const r = await venues.apply(db.event.id, v.id);
    if (r.ok) await Promise.all([remoteStore.sync(), invalidate('refs')]);
    report(r, `Cargado: ${v.name}. Revisá precios y fechas de las tandas en Precios y entradas.`);
    setBusy(null);
  }

  async function remove(v: Venue) {
    if (!(await confirm({ title: `¿Borrar "${v.name}"?`, text: 'Se borra solo el lugar guardado. Las fechas que ya se crearon con él no cambian.', ok: 'Borrar', danger: true }))) return;
    setBusy(v.id);
    const r = await venues.remove(v.id);
    report(r, 'Lugar borrado');
    if (r.ok) await load();
    setBusy(null);
  }

  return (
    <Card className="mt-4">
      <CardTitle>Lugar guardado</CardTitle>
      <p className="mb-4 max-w-[64ch] text-sm text-muted">
        Guardá cómo es este lugar (dirección, aforo, entradas con sus tandas, precios y cupos, y el plano con las mesas) para crear la próxima fecha ahí sin cargar todo de nuevo. No guarda ventas ni personas.
      </p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Nombre del lugar" className="min-w-[220px] flex-1">
          <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Por ejemplo: Castelar" />
        </Field>
        <Button type="submit" variant="secondary" loading={busy === 'save'} disabled={!name.trim() || busy !== null}>Guardar este lugar</Button>
      </form>

      {loadError && <p role="alert" className="mt-3 text-sm text-bad-ink">No se pudieron traer los lugares guardados: {loadError}</p>}

      {activeTypes === 0 && !!list?.length && (
        <div className="mt-4 rounded-[var(--radius-ctl)] bg-surface-2 px-4 py-3">
          <p className="font-semibold">Esta fecha todavía no tiene entradas</p>
          <p className="mb-3 text-sm text-muted">Cargá las entradas, tandas, precios y el plano de un lugar guardado. Después los ajustás en Precios y entradas.</p>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Lugar" className="min-w-[220px] flex-1">
              <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Elegí un lugar</option>
                {list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </Field>
            <Button variant="primary" loading={busy === 'apply'} disabled={!pick || busy !== null} onClick={apply}>Cargar lugar</Button>
          </div>
        </div>
      )}

      {!!list?.length && (
        <ul className="mt-4 flex flex-col gap-2" aria-label="Lugares guardados">
          {list.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-[var(--radius-ctl)] border border-line px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{v.name}</p>
                <p className="text-sm text-muted">{venueSummary(v)}{v.address ? ` · ${v.address}` : ''}</p>
              </div>
              <Button variant="ghost" loading={busy === v.id} disabled={busy !== null} onClick={() => void remove(v)} aria-label={`Borrar ${v.name}`}>Borrar</Button>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </Card>
  );
}
