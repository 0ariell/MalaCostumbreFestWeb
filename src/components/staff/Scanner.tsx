import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';

/**
 * Lector de QR con la cámara del celular (@zxing/browser, se carga solo cuando se usa).
 * Ignora el mismo código durante 3 s para no escanear dos veces seguidas.
 */
export function Scanner({ onScan, label = 'Abrir cámara' }: { onScan: (text: string) => void; label?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const last = useRef({ text: '', at: 0 });
  const handler = useRef(onScan);
  handler.current = onScan;

  useEffect(() => {
    if (!on || !video.current) return;
    let controls: { stop: () => void } | undefined;
    let cancelled = false;
    (async () => {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        const reader = new BrowserQRCodeReader();
        controls = await reader.decodeFromVideoDevice(undefined, video.current!, (result) => {
          if (!result) return;
          const text = result.getText();
          const now = Date.now();
          if (text === last.current.text && now - last.current.at < 3000) return;
          last.current = { text, at: now };
          handler.current(text);
        });
        if (cancelled) controls.stop();
      } catch {
        setError('No pudimos abrir la cámara. Revisá los permisos del navegador o usá la búsqueda por DNI.');
        setOn(false);
      }
    })();
    return () => { cancelled = true; controls?.stop(); };
  }, [on]);

  return (
    <div className="flex flex-col gap-2">
      {on && (
        <div className="relative overflow-hidden rounded-[var(--radius-box)] border border-line-strong bg-black">
          <video ref={video} className="aspect-square w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-[18%] rounded-[var(--radius-box)] border-2 border-chrome/80 shadow-[0_0_0_999px_rgba(0,0,0,.35)]" />
        </div>
      )}
      <Button variant={on ? 'secondary' : 'primary'} size="lg" onClick={() => { setError(''); setOn((v) => !v); }}>
        {on ? 'Cerrar cámara' : label}
      </Button>
      {error && <p className="text-sm text-[#fca5a5]">{error}</p>}
    </div>
  );
}
