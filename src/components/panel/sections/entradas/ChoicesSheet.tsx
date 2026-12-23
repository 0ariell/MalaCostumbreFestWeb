import { useState } from 'react';
import { api } from '@/lib/data';
import { choiceLimit, isExtra, needOf, optionNames, optionsOf, rulesOf } from '@/lib/domain/extras';
import { money } from '@/lib/domain/money';
import { typesSorted } from '@/lib/domain/batches';
import type { ChoiceRule, DB, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Choice, EmptyState, Field, Modal, Stepper } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { report } from '@/components/ui/toast';
import { RemoteChangeNotice, useDraft, useLastChange } from '../../useDraft';
import { SheetFooter, useGuardedClose } from './Sheets';
import type { Submit } from './NewEntrySheet';

/** Una regla en una línea, como la va a vivir el comprador. Se usa en la tarjeta y en el editor. */
export function ruleText(db: DB, t: TicketType, r: ChoiceRule): string {
  const n = needOf(r, t, 1), options = optionsOf(db, r);
  if (!options.length) return 'Marcá al menos un adicional.';
  const what = options.length === 1 ? `${n > 1 ? `${n}× ` : ''}${options[0]!.t.name}` : `${n} a elección entre ${optionNames(db, r)}`;
  return r.included ? `Incluye ${what}, sin pagar de más` : `Obliga a sumar ${what}, y se cobra aparte`;
}

const newRule = (): ChoiceRule => ({ id: `r-${crypto.randomUUID().slice(0, 8)}`, title: '', pick: 1, per: 'entrada', included: true, options: [] });

/** "Adicionales que lleva": qué tiene que elegir sí o sí quien compra esta entrada (decisión 023). */
export function ChoicesSheet({ db, type, onDone, onNew }: { db: DB; type: TicketType; onDone: () => void; onNew: () => void }) {
  const d = useDraft({ choices: rulesOf(type) });
  const rules = d.draft.choices;
  const last = useLastChange(type.id);
  const [busy, setBusy] = useState(false);
  const close = useGuardedClose(d.dirty, onDone);
  const extras = typesSorted(db).filter((t) => isExtra(t) && !t.archivedAt);
  const set = (id: string, patch: Partial<ChoiceRule>) => d.set({ choices: rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const limit = rules.length ? choiceLimit(db, { ...type, choices: rules }) : Infinity;

  async function save(e: Submit) {
    e.preventDefault();
    if (!d.dirty) { onDone(); return; }
    const choices = rules.map((r) => ({ ...r, title: r.title.trim(), options: r.options.filter((id) => extras.some((t) => t.id === id)) }));
    const bad = choices.find((r) => r.title.length < 2 || !r.options.length);
    if (bad) { report({ ok: false, error: bad.title.length < 2 ? 'Ponele un título a cada elección (ej. Elegí tu prenda).' : `Marcá al menos un adicional en “${bad.title}”.` }, ''); return; }
    setBusy(true);
    const ok = report(await api.updateTicketType(type.id, { choices }), choices.length ? `Listo: así se vende ${type.name} desde ahora` : `${type.name} ya no lleva adicionales`);
    setBusy(false);
    if (ok) { d.saved(); onDone(); }
  }

  return (
    <Modal open onClose={close.request} title={`Adicionales de ${type.name}`}>
      {!extras.length ? (
        <EmptyState title="Primero creá un adicional" action={<Button variant="primary" onClick={onNew}><Icon name="plus" size={16} /> Crear un adicional</Button>}>
          Un vaso, una remera, el bus o el estacionamiento. Después volvés acá y elegís cuáles lleva {type.name}.
        </EmptyState>
      ) : (
        <form className="flex flex-col gap-5" onSubmit={(e) => void save(e)}>
          {d.remote && <RemoteChangeNotice who={last?.who} onDiscard={d.discard} />}
          <p className="text-[15px] text-muted">Quien compre {type.name} va a tener que elegir esto antes de pagar. No cambia lo que ya se vendió.</p>
          {rules.map((r, i) => (
            <fieldset key={r.id} className="tt-rule">
              <legend className="sr-only">Elección {i + 1}</legend>
              <div className="flex items-end gap-2">
                <Field label="Lo que lee el comprador" className="flex-1"><input className="input" autoFocus={!r.title} maxLength={60} value={r.title} placeholder="Ej. Elegí tu prenda" onChange={(e) => set(r.id, { title: e.target.value })} /></Field>
                <button type="button" className="tt-new-remove" aria-label={`Quitar ${r.title || `la elección ${i + 1}`}`} onClick={() => d.set({ choices: rules.filter((x) => x.id !== r.id) })}><Icon name="trash" size={18} /></button>
              </div>
              <div role="group" aria-label="Entre qué elige" className="flex flex-col gap-1.5">
                <p className="text-sm font-medium text-ink/90">Entre qué elige</p>
                <ul className="tt-options">
                  {extras.map((t) => {
                    const o = optionsOf(db, { ...r, options: [t.id] })[0];
                    return (
                      <li key={t.id}><label>
                        <input type="checkbox" checked={r.options.includes(t.id)} onChange={(e) => set(r.id, { options: extras.map((x) => x.id).filter((id) => (id === t.id ? e.target.checked : r.options.includes(id))) })} />
                        <span className="min-w-0 flex-1 truncate font-semibold">{t.name}</span>
                        <span className={`num shrink-0 text-[13px] ${o?.left ? 'text-muted' : 'text-warn-ink'}`}>{!o ? 'Oculto: no se ofrece' : o.left ? `${o.price ? money(o.price) : 'Gratis'} · quedan ${o.left}` : 'Sin stock'}</span>
                      </label></li>
                    );
                  })}
                </ul>
              </div>
              <Choice name={`rule-pay-${r.id}`} label="¿Cómo se cobra?" value={r.included ? 'si' : 'no'} onChange={(v) => set(r.id, { included: v === 'si' })}
                options={[{ value: 'si', label: 'Va incluido', detail: 'En el precio de la entrada.' }, { value: 'no', label: 'Se cobra aparte', detail: 'Se suma su precio al total.' }]} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Cuántos elige"><Stepper label="cuántos elige" min={1} max={10} value={r.pick} onChange={(pick) => set(r.id, { pick })} /></Field>
              </div>
              {type.peoplePerUnit > 1 && <Choice name={`rule-per-${r.id}`} label="Por cada" value={r.per} onChange={(per) => set(r.id, { per })}
                options={[{ value: 'entrada', label: 'Compra', detail: `${r.pick} para todo el grupo.` }, { value: 'persona', label: 'Persona', detail: `${r.pick * type.peoplePerUnit} para un grupo de ${type.peoplePerUnit}.` }]} />}
              <p role="status" className="text-[14px] text-muted">{type.name}: <b className="text-ink">{ruleText(db, type, r)}</b>.</p>
            </fieldset>
          ))}
          {rules.length < 5 && <Button type="button" variant={rules.length ? 'ghost' : 'secondary'} className="self-start" onClick={() => d.set({ choices: [...rules, newRule()] })}><Icon name="plus" size={16} /> {rules.length ? 'Agregar otra elección' : 'Agregar una elección'}</Button>}
          {!d.dirty && <p className="text-[14px] text-muted">¿No está lo que buscás? <button type="button" className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-ink underline underline-offset-4" onClick={onNew}>Crear un adicional</button></p>}
          {rules.length > 0 && rules.every((r) => r.options.length) && Number.isFinite(limit) && <p className={`text-[14px] ${limit < 1 ? 'text-warn-ink' : 'text-muted'}`}>{limit < 1 ? `Con el stock de hoy no se puede vender ninguna ${type.name}: sumá cupo a esos adicionales.` : `Con el stock de hoy alcanza para ${limit} ${type.name}.`}</p>}
          <SheetFooter asking={close.asking} keep={close.keep} discard={onDone} busy={busy} saveLabel="Guardar" disabled={!d.dirty}
            extra={<Button type="button" variant="ghost" onClick={close.request}>Cancelar</Button>} />
        </form>
      )}
    </Modal>
  );
}
