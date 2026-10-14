/**
 * "¿Cornudo o infiel?" (plan 14 · §5): opcional pero bien a la vista en la compra.
 * Un toque elige, otro toque en el mismo lo saca. Solo se cuentan totales.
 */
export type Vibe = 'cornudo' | 'infiel';

const OPTIONS: { value: Vibe; label: string }[] = [
  { value: 'cornudo', label: 'Cornudo' },
  { value: 'infiel', label: 'Infiel' },
];

export function VibePicker({ value, onChange }: { value: Vibe | null; onChange: (v: Vibe | null) => void }) {
  return (
    <fieldset>
      <legend className="flyer text-[26px]">¿Cornudo o infiel?</legend>
      <p className="mt-1 text-[15px] text-muted">Opcional. No cambia tu compra: suma al contador de la fiesta.</p>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="¿Cornudo o infiel?">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)}
            className={`flyer min-h-20 cursor-pointer rounded-[18px] text-[32px] transition-colors ${value === o.value ? 'bg-white text-black' : 'text-white ring-1 ring-white/30 hover:ring-white/70'}`}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
