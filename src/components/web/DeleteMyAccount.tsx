import { useState } from 'react';
import { Modal } from '@/components/ui/primitives';
import { useConfirmDelete } from '@/components/ui/useConfirm';
import { report } from '@/components/ui/toast';
import { api } from '@/lib/data';
import { accounts } from '@/lib/data/supabase/accounts';
import { blockerText } from '@/lib/domain/accounts';
import { Pill } from './ui';

/**
 * "Borrar mi cuenta" (Ley 25.326: derecho a borrar tus datos). Discreto, al final de Tus datos.
 * Antes pregunta a la base si se puede: con entradas para una fecha que no pasó, plata a cargo o una compra en curso
 * no se puede, y se explica por qué. Se confirma escribiendo el propio mail; lo borra la edge function borrar-cuenta.
 */
export function DeleteMyAccount({ userId, email }: { userId: string; email: string }) {
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState('');
  const { confirmDelete, dialog } = useConfirmDelete();

  async function start() {
    setBusy(true);
    const check = await accounts.deletable(userId);
    setBusy(false);
    if (!check.ok) return void report(check, '');
    if (!check.value.deletable) return setBlocked(blockerText(check.value.reasons, true));
    const yes = await confirmDelete({
      what: 'tu cuenta', name: email,
      detail: <>Se borran tu acceso y tus datos (nombre, mail, DNI y teléfono). Tus compras anteriores quedan guardadas <b className="text-ink">sin tu nombre</b>, porque son parte de las cuentas de la fiesta. Las entradas de fechas que ya pasaron dejan de estar a tu nombre.</>,
      note: 'Si querés volver, vas a tener que crear una cuenta nueva.',
    });
    if (!yes) return;
    setBusy(true);
    const r = await accounts.deleteMyAccount(email);
    if (!r.ok) { setBusy(false); return void report(r, ''); }
    await api.logout().catch(() => undefined);
    location.href = '/?cuenta=borrada';
  }

  return (
    <div className="flex flex-col items-start gap-2 border-t border-line pt-5">
      <button type="button" disabled={busy} onClick={() => void start()} aria-busy={busy || undefined}
        className="cursor-pointer text-sm text-muted underline underline-offset-4 hover:text-ink disabled:cursor-wait disabled:opacity-60">
        {busy ? 'Un momento…' : 'Borrar mi cuenta'}
      </button>
      <Modal open={!!blocked} onClose={() => setBlocked('')} title="Todavía no podés borrar tu cuenta">
        <p className="text-[15px] text-muted">{blocked}</p>
        <p className="text-[15px] text-muted">Si necesitás ayuda, escribinos a hola@malacostumbrefest.com.ar.</p>
        <div className="flex justify-end"><Pill size="md" onClick={() => setBlocked('')}>Entendido</Pill></div>
      </Modal>
      {dialog}
    </div>
  );
}
