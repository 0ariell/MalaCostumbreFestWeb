import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Modal } from '@/components/ui/primitives';
import { pairCode } from '@/lib/door/barLive';

/** QR de la caja: un celular de la barra lo escanea y queda conectado como escáner de esta caja. */
export function PairDialog({ open, onClose, shiftId, station }: { open: boolean; onClose: () => void; shiftId: string; station: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void QRCode.toString(pairCode(shiftId), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#130a24', light: '#ffffff' } }).then((s) => { if (alive) setSvg(s); });
    return () => { alive = false; };
  }, [open, shiftId]);
  return (
    <Modal open={open} onClose={onClose} title="Conectar un celular">
      <div className="flex flex-col items-center gap-4 text-center">
        <div role="img" aria-label={`Código para conectar un celular a ${station}`} className="size-60 rounded-[var(--radius-box)] bg-white p-3 [&_svg]:block [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        <ol className="flex max-w-sm list-decimal flex-col gap-1.5 pl-5 text-left text-[16px]">
          <li>En el celular, entrá a Barra con un usuario de la barra.</li>
          <li>Tocá <b>Usar como escáner de una caja</b> y escaneá este código.</li>
          <li>Lo que escanee el celular aparece acá al instante.</li>
        </ol>
        <p className="text-sm text-muted">Si el celular entra con tu mismo usuario, ya está conectado: no hace falta este código.</p>
      </div>
    </Modal>
  );
}
