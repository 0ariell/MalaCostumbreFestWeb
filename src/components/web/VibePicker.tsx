import { Pill } from './ui';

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
          <Pill key={o.value} size="head" tone={value === o.value ? 'chrome' : 'outline'} aria-pressed={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)}>
            <span aria-hidden className={`size-2 rounded-full ${value === o.value ? 'bg-current' : 'bg-current opacity-50'}`} />
            {o.label}
          </Pill>
        ))}
      </div>
    </fieldset>
  );
}
