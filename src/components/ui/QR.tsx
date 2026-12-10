import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { isSignedToken, staticToken } from '@/lib/domain/qr';
import { LoadingState } from './LoadingState';

/**
 * QR de la entrada: el mismo QR fijo que llega por mail (MC1.<id>.S.<firma>), así nadie se confunde
 * entre el del mail y el de la web. Deja de servir si la entrada se transfiere o se reparte.
 * La clave para firmarlo solo la recibe quien es dueño de la entrada. Si la fecha usa QR firmados (F7.2), la base
 * manda directamente el QR armado por el servidor (empieza con "MC2.") y se muestra tal cual.
 */
export function TicketQR({ ticketId, secret, size = 180 }: { ticketId: string; secret: string; size?: number }) {
  const [svg, setSvg] = useState('');
  const [token, setToken] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const t = isSignedToken(secret) ? secret : await staticToken(ticketId, secret);
      const s = await QRCode.toString(t, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#130a24', light: '#ffffff' } });
      if (alive) { setSvg(s); setToken(t); }
    })();
    return () => { alive = false; };
  }, [ticketId, secret]);

  return (
    <div className="flex flex-col items-center gap-2">
      {svg ? <div
        className="rounded-[var(--radius-box)] bg-white p-2.5 [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
        style={{ width: size, height: size }}
        aria-label="Código QR de la entrada"
        role="img"
        dangerouslySetInnerHTML={{ __html: svg }}
      /> : <div style={{ width: size, height: size }} className="rounded-[var(--radius-box)] bg-white p-3"><LoadingState label="Preparando QR…" className="loading-on-paper h-full items-center text-center" /></div>}
      <span className="sr-only" data-qr-token={token} />
    </div>
  );
}
