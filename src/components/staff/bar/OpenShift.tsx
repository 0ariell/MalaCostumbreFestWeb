import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/primitives';
import { MoneyInput } from '@/components/ui/MoneyInput';

/**
 * Antes de cobrar, cada barman abre SU caja: nombre de la barra y la plata con la que arranca (el cambio que le dieron).
 * Todo lo que cobre queda en esa caja y al cerrarla se cuenta la plata contra lo que registró el sistema.
 */
export function OpenShift({ station, onOpen }: { station: string; onOpen: (station: string, float: number) => Promise<string | null> }) {
  const [name, setName] = useState(station);
  const [float, setFloat] = useState(0);
  const [zeroOk, setZeroOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true); setError('');
    const problem = await onOpen(name, float);
    setBusy(false);
    if (problem) setError(problem);
  }
  return (
    <section aria-labelledby="open-title" className="mx-auto flex max-w-md flex-col gap-5 pt-4">
      <div className="flex flex-col gap-1.5">
        <h2 id="open-title" className="title-page">Abrí tu caja</h2>
        <p className="text-[17px] text-muted">Contá la plata con la que arrancás y cargala. Todo lo que cobres queda en tu caja.</p>
      </div>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Nombre de la barra"><input id="shift-station" className="input h-14 text-lg" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
        <Field label="Plata con la que abrís" hint="El cambio que te dieron. Si no tenés nada, dejalo en $0 y marcalo abajo.">
          <MoneyInput id="shift-float" className="input h-16 text-2xl" value={float} onChange={(e) => { setFloat(Number(e.target.value)); setZeroOk(false); }} />
        </Field>
        {float === 0 && (
          <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2 text-[16px] font-semibold text-warn-ink">
            <input type="checkbox" className="size-5 shrink-0" checked={zeroOk} onChange={(e) => setZeroOk(e.target.checked)} />
            <span>Arranco sin plata ($0).</span>
          </label>
        )}
        {error && <p role="alert" className="rounded-[var(--radius-ctl)] bg-bad/10 px-3 py-2.5 text-[16px] font-semibold text-bad-ink">{error}</p>}
        <Button type="submit" variant="primary" className="h-16 text-lg" loading={busy} disabled={!name.trim() || (float === 0 && !zeroOk)}>Abrir caja</Button>
      </form>
    </section>
  );
}
