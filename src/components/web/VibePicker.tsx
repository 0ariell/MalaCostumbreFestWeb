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
      <legend className="text-sm font-semibold">¿Cornudo o infiel? <span className="font-normal text-muted">Opcional</span></legend>
      <div className="mt-2 flex gap-2" role="group" aria-label="¿Cornudo o infiel?">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${value === o.value ? 'bg-chrome text-black' : 'text-white ring-1 ring-white/30 hover:ring-white/70'}`}>
            <span aria-hidden className={`size-2 rounded-full ${value === o.value ? 'bg-black' : 'bg-white/30'}`} />
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
