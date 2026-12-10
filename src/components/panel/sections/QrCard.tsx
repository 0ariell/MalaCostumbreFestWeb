import { useState } from 'react';
import { Card, CardTitle, Choice } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/useConfirm';
import { remoteStore } from '@/lib/data/supabase/store';
import { rpc } from '@/lib/data/client';
import { invalidate } from '@/lib/data/query';
import { useBaseDB } from './shared';

type Mode = 'no' | 'ambos' | 'solo';
const MODES: { value: Mode; label: string; detail: string }[] = [
  { value: 'ambos', label: 'Nuevos y viejos', detail: 'Se muestra el QR nuevo y la puerta acepta también el de antes.' },
  { value: 'solo', label: 'Solo nuevos', detail: 'La puerta rechaza los QR de antes. Más seguro sin señal.' },
  { value: 'no', label: 'Como antes', detail: 'Se vuelve a mostrar el QR de siempre (para volver atrás). Los nuevos que ya salieron siguen sirviendo.' },
];

/**
 * QR firmados (F7.2), en Datos del evento y solo para dueños. El QR nuevo lo arma el servidor con una firma que no se
 * puede inventar; la puerta lo comprueba aunque no tenga señal. Cada fecha elige si acepta también el QR de antes.
 */
export function QrCard() {
  const db = useBaseDB();
  const { confirm, dialog } = useConfirm();
  const saved = (db.settings as { qrFirma?: string }).qrFirma;
  const current: Mode = saved === 'no' || saved === 'solo' ? saved : 'ambos';
  const [busy, setBusy] = useState(false);

  async function change(next: Mode) {
    if (next === current || busy) return;
    if (next === 'solo' && !(await confirm({
      title: '¿Aceptar solo QR nuevos?',
      text: 'Los QR que salieron antes (mails viejos o capturas) dejan de servir en la puerta y en la barra: esas personas abren "Mis entradas" o se las busca por DNI. Las puertas tienen que actualizar la lista antes de abrir.',
      ok: 'Solo nuevos',
    }))) return;
    setBusy(true);
    const r = await rpc<unknown>('owner_set_qr_mode', { p_event: db.event.id, p_mode: next });
    if (r.ok) await Promise.all([remoteStore.sync(), invalidate('refs')]);
    report(r, 'Listo. Las puertas lo toman al actualizar la lista.');
    setBusy(false);
  }

  return (
    <Card className="mt-4">
      <CardTitle>QR de las entradas</CardTitle>
      <p className="mb-4 max-w-[64ch] text-sm text-muted">
        El QR nuevo lo firma el sistema: nadie lo puede inventar y la puerta lo comprueba aunque no tenga señal. Cambia solo si la entrada se transfiere o se reparte.
      </p>
      <div aria-busy={busy}>
        <Choice name={`qr-mode-${db.event.id}`} label="Qué QR acepta esta fecha" value={current} options={MODES} onChange={(v) => void change(v)} />
      </div>
      {dialog}
    </Card>
  );
}
