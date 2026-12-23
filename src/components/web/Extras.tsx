import { extraText } from '@/lib/domain/extraText';
import { setPick, type ChoiceLine, type Picks } from '@/lib/domain/choices';
import { unitFee, unitPrice } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import type { Batch, TicketType } from '@/lib/domain/types';
import { ChoiceRow, Pill } from './ui';

/** Adicionales en la compra (decisión 023): lo que se elige sí o sí con una entrada y lo que se suma aparte. */

function CountStepper({ name, q, max, gone, change, first = 'Agregar' }: { name: string; q: number; max: number; /** Sin stock (no es lo mismo que haber llegado al tope). */ gone: boolean; change: (q: number) => void; first?: string }) {
  if (q === 0) return <Pill type="button" tone="outline" size="sm" disabled={max < 1} onClick={() => change(1)} aria-label={`${first} ${name}`}>{gone ? 'Agotado' : first}</Pill>;
  const step = 'web-action web-step grid size-11 place-items-center rounded-[inherit] text-xl font-bold focus-visible:outline-offset-[-3px] disabled:opacity-30';
  return (
    <span className="web-stepper flex h-11 shrink-0 items-center rounded-[var(--web-btn-radius,9999px)] bg-white text-black">
      <button type="button" className={step} onClick={() => change(q - 1)} aria-label={`Quitar ${name}`}>−</button>
      <span className="num w-6 text-center text-[18px] font-bold" aria-live="polite">{q}</span>
      <button type="button" className={step} disabled={q >= max} onClick={() => change(q + 1)} aria-label={`Agregar otro ${name}`}>+</button>
    </span>
  );
}

const missingText = (l: ChoiceLine) => (l.need === 1 ? 'Elegí una opción para seguir.' : `Te falta elegir ${l.missing} de ${l.need}.`);
export const choiceId = (l: ChoiceLine) => `co-elegir-${l.type.id}-${l.rule.id}`;

/** "Elegí tu prenda": una sección por elección, con todo a la vista. Nada viene marcado de antemano. */
export function ChoiceSections({ lines, picks, onChange, tried }: { lines: ChoiceLine[]; picks: Picks; onChange: (p: Picks) => void; tried: boolean }) {
  return <>{lines.filter((l) => !l.auto).map((l) => {
    const id = choiceId(l), bad = tried && l.missing > 0;
    const price = (n: number) => (l.rule.included ? '' : n > 0 ? `+${money(n)}` : 'Sin cargo');
    return (
      <section key={id} aria-labelledby={id} className="mt-8">
        <h2 id={id} tabIndex={-1} className="flyer text-[26px] outline-none">{l.rule.title}</h2>
        <p className="mt-1 text-[15px] text-muted">
          {l.rule.included ? `Viene con ${l.type.name}: no pagás de más.` : `Va sí o sí con ${l.type.name} y se suma al total.`}
          {l.need > 1 && <> <b role="status" className="num text-white">Elegiste {l.got} de {l.need}.</b></>}
        </p>
        <div className={`mt-3 flex flex-col gap-2 rounded-[18px] ${bad ? 'ring-2 ring-bad' : ''}`} {...(l.need === 1 ? { role: 'radiogroup', 'aria-labelledby': id } : { role: 'group', 'aria-labelledby': id })}>
          {l.options.map((o) => {
            const q = l.picked[o.t.id] ?? 0, gone = o.left < 1;
            if (l.need === 1) return (
              <div key={o.t.id} className={`pay-row rounded-[18px] px-4 ${q ? 'is-on' : ''}`}>
                <ChoiceRow checked={q > 0} disabled={gone} onClick={() => onChange(setPick(picks, l, o.t.id, 1))} title={o.t.name}
                  hint={gone ? 'Agotado' : [price(o.price), o.b?.description?.trim()].filter(Boolean).join(' · ') || undefined} />
              </div>
            );
            return (
              <div key={o.t.id} className={`pay-row flex min-h-16 items-center justify-between gap-3 rounded-[18px] px-4 py-3 ${q ? 'is-on' : ''}`}>
                <span className={`min-w-0 ${gone ? 'opacity-55' : ''}`}><span className="block text-[17px] font-semibold text-white">{o.t.name}</span>{!gone && price(o.price) && <span className="num block text-[14px] text-muted">{price(o.price)} cada uno</span>}</span>
                <CountStepper name={o.t.name} q={q} gone={gone} max={Math.min(o.left, q + l.missing)} first="Elegir" change={(n) => onChange(setPick(picks, l, o.t.id, n))} />
              </div>
            );
          })}
        </div>
        {bad && <p role="alert" className="mt-2 text-[15px] text-bad-ink">{missingText(l)}</p>}
      </section>
    );
  })}</>;
}

/** "¿Sumás algo más?": los adicionales que se venden sueltos, sin salir de la compra. */
export function AddExtras({ rows, onChange }: { rows: { t: TicketType; b: Batch; q: number; /** Stock que queda después de lo elegido con las entradas. */ left: number; max: number }[]; onChange: (typeId: string, q: number) => void }) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby="co-sumar" className="mt-8">
      <h2 id="co-sumar" className="flyer text-[26px]">¿Sumás algo más?</h2>
      <p className="mt-1 text-[15px] text-muted">Opcional. Cada cosa lleva su propio QR.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {rows.map(({ t, b, q, left, max }) => (
          <li key={t.id} className={`pay-row flex min-h-16 items-center justify-between gap-3 rounded-[18px] px-4 py-3 ${q ? 'is-on' : ''}`}>
            <span className="min-w-0">
              <span className="block text-[17px] font-semibold text-white">{t.name}</span>
              <span className="block text-[14px] text-muted"><b className="num text-white/85">{b.free ? 'Gratis' : money(unitPrice(b) + unitFee(b))}</b>{b.description?.trim() ? ` · ${b.description.trim()}` : ''}</span>
            </span>
            <CountStepper name={t.name} q={q} gone={left < 1} max={Math.min(max, left)} change={(n) => onChange(t.id, n)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Cómo se usan los adicionales de una compra, en una frase por clase ("El bus: al subir."). */
export function extrasUse(types: TicketType[]): string {
  const kinds = [...new Set(types.map((t) => extraText(t)))];
  return kinds.length === 1 ? `${types.length === 1 ? `${types[0]!.name} va` : 'Los adicionales van'} con su propio QR: lo mostrás ${kinds[0]!.use}.` : `Cada adicional va con su propio QR: ${kinds.map((k) => `${k.label.toLowerCase()}, ${k.use}`).join('; ')}.`;
}
