/**
 * "¿Cornudo o infiel?" (plan 14 · §5): opcional pero bien a la vista en la compra.
 * Un toque elige, otro toque en el mismo lo saca. Solo se cuentan totales.
 */
export type Vibe = 'cornudo' | 'infiel';

const OPTIONS: { value: Vibe; emoji: string; label: string }[] = [
  { value: 'cornudo', emoji: '🦌', label: 'Cornudo/a' },
  { value: 'infiel', emoji: '😈', label: 'Infiel' },
];

export function VibePicker({ value, onChange }: { value: Vibe | null; onChange: (v: Vibe | null) => void }) {
  return (
    <fieldset className="rounded-[var(--radius-box)] border border-violet/40 bg-violet/8 p-4">
      <legend className="sr-only">¿Cornudo o infiel?</legend>
      <p className="text-[15px] font-semibold">De onda: ¿vos sos…?</p>
      <p className="text-[13px] text-muted">No cambia nada de tu compra. Es para el contador de la fiesta.</p>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="¿Cornudo o infiel?">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)}
            className={`flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-ctl)] border text-[16px] font-semibold transition-colors ${value === o.value ? 'border-chrome bg-chrome text-on-chrome' : 'border-line-strong bg-surface hover:bg-surface-2'}`}>
            <span aria-hidden className="text-xl">{o.emoji}</span>{o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
