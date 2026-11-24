import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useConfirmDelete } from '@/components/ui/useConfirm';
import { report } from '@/components/ui/toast';
import { accounts } from '@/lib/data/supabase/accounts';
import { blockerText, type Deletable } from '@/lib/domain/accounts';

/**
 * "Borrar cuenta" (para siempre). Se monta solo cuando se abre la persona: ahí le pregunta a la base si se puede
 * (owner_account_deletable) y, si no, queda apagado con el motivo. Se confirma escribiendo su mail.
 * Lo hace la edge function borrar-cuenta: borra su login y sus datos; sus compras quedan anónimas.
 */
export function DeleteAccount({ userId, name, email, onDeleted }: { userId: string; name: string; email: string; onDeleted?: () => void }) {
  const [check, setCheck] = useState<Deletable | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { confirmDelete, dialog } = useConfirmDelete();
  useEffect(() => {
    let on = true;
    void accounts.deletable(userId).then((r) => { if (!on) return; if (r.ok) { setCheck(r.value); setError(''); } else setError(r.error); });
    return () => { on = false; };
  }, [userId]);

  async function run() {
    const yes = await confirmDelete({
      what: `la cuenta de ${name}`, name: email,
      detail: <>Se borran su acceso y sus datos personales (nombre, mail, DNI y teléfono). <b className="text-ink">Sus compras y entradas quedan guardadas, sin su nombre</b>, para que las cuentas de la fiesta sigan cerrando.</>,
      note: 'Si solo querés que no entre más al panel, usá "Quitar acceso".',
    });
    if (!yes) return;
    setBusy(true);
    const r = await accounts.deleteAccount(userId, email);
    setBusy(false);
    if (report(r, `Listo: la cuenta de ${name} se borró.`)) onDeleted?.();
  }

  const blocked = check && !check.deletable;
  const why = error ? `No pudimos revisar si se puede borrar: ${error}` : blocked ? `No se puede borrar: ${blockerText(check.reasons)}` : '';
  const whyId = `borrar-${userId}`;
  return (
    <div className="flex flex-col items-start gap-1">
      <Button size="sm" variant="danger" loading={busy} disabled={!check || !!blocked} onClick={() => void run()} aria-describedby={why ? whyId : undefined}>
        {!check && !error ? 'Revisando…' : 'Borrar cuenta'}
      </Button>
      {why && <p id={whyId} className="max-w-sm text-[13px] leading-snug text-muted">{why}</p>}
      {dialog}
    </div>
  );
}
