import { choiceCost, choiceLimit, needOf, optionNames, optionsOf, rulesOf } from '@/lib/domain/extras';
import { money } from '@/lib/domain/money';
import type { DB, TicketType } from '@/lib/domain/types';

/** En la tarjeta de la entrada: qué trae o qué suma, antes de tocar "Agregar". */
export function ChoiceNote({ db, t, className = '' }: { db: DB; t: TicketType; className?: string }) {
  const rules = rulesOf(t);
  if (!rules.length) return null;
  const { min, varies } = choiceCost(db, t);
  return (
    <>
      {rules.map((r) => {
        const n = needOf(r, t, 1), one = optionsOf(db, r).length === 1;
        if (!optionNames(db, r)) return null;
        const what = one ? `${n > 1 ? `${n}× ` : ''}${optionNames(db, r)}` : `${n > 1 ? `${n} a elección` : 'a elección'}: ${optionNames(db, r)}`;
        return <span key={r.id} className={`block ${className}`}>{r.included ? `Incluye ${what}.` : `Lleva sí o sí${one ? '' : ','} ${what}.`}</span>;
      })}
      {min > 0 && <span className={`block font-semibold ${className}`}>{varies ? 'Desde ' : ''}{money(min)} más por esos adicionales.</span>}
      {choiceLimit(db, t) < 1 && <span className={`block font-semibold ${className}`}>Por ahora no se puede comprar: se agotó lo que lleva.</span>}
    </>
  );
}
