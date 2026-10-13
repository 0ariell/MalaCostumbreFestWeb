import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';

/**
 * Acción que no se puede deshacer en dos toques: el primero pide confirmación
 * (en el mismo lugar, sin ventana emergente) y se cancela sola a los 4 segundos.
 */
export function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => Promise<unknown> }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  return armed ? (
    <Button size="sm" variant="danger" loading={busy} onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); setArmed(false); }}>{confirm}</Button>
  ) : (
    <Button size="sm" variant="ghost" onClick={() => setArmed(true)}>{label}</Button>
  );
}
