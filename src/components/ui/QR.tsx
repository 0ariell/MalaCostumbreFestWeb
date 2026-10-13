import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { dynamicToken, ROTATION_SECONDS, staticToken } from '@/lib/domain/qr';

/**
 * QR de la entrada. Modo dinámico: se regenera cada 30 s con una barra de tiempo.
 * En producción el secreto se obtiene de una Edge Function autenticada (qr-token)
 * y solo el dueño de la entrada lo recibe.
 */
export function TicketQR({ ticketId, secret, mode = 'dynamic', size = 180 }: { ticketId: string; secret: string; mode?: 'dynamic' | 'static'; size?: number }) {
  const [svg, setSvg] = useState('');
  const [left, setLeft] = useState(ROTATION_SECONDS);
  const [token, setToken] = useState('');

  useEffect(() => {
    let alive = true;
    let lastWindow = -1;
    async function tick() {
      const now = Date.now();
      const w = Math.floor(now / 1000 / ROTATION_SECONDS);
      setLeft(ROTATION_SECONDS - (Math.floor(now / 1000) % ROTATION_SECONDS));
      if (mode === 'static' ? lastWindow !== -1 : w === lastWindow) return;
      lastWindow = w;
      const t = mode === 'static' ? await staticToken(ticketId, secret) : await dynamicToken(ticketId, secret, now);
      const s = await QRCode.toString(t, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#130a24', light: '#ffffff' } });
      if (alive) { setSvg(s); setToken(t); }
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => { alive = false; clearInterval(id); };
  }, [ticketId, secret, mode]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className="rounded-[var(--radius-box)] bg-white p-2.5 [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
        style={{ width: size, height: size }}
        aria-label="Código QR de la entrada"
        role="img"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {mode === 'dynamic' && (
        <>
          <div className="h-[3px] overflow-hidden bg-surface-3" style={{ width: size }}>
            <div className="h-full bg-chrome transition-[width] duration-1000 ease-linear" style={{ width: `${(left / ROTATION_SECONDS) * 100}%` }} />
          </div>
          <span className="text-xs text-faint">El código cambia cada {ROTATION_SECONDS} s</span>
        </>
      )}
      <span className="sr-only" data-qr-token={token} />
    </div>
  );
}
