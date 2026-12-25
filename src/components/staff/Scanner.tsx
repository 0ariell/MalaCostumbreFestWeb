import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/LoadingState';

/**
 * Lector de QR con la cámara del celular.
 *  - Android/Chrome: lector nativo del navegador (BarcodeDetector), más rápido y sin bajar nada.
 *  - iPhone/Safari (no lo tiene): @zxing/browser, que se baja solo cuando se abre la cámara.
 * Ignora el mismo código durante 3 s para no escanear dos veces seguidas. Si `onScan` devuelve true (ese QR ya se resolvió),
 * no lo vuelve a leer hasta que pase 3 s fuera de la cámara: si no, el verde pasaba solo a "ya ingresó".
 */
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
async function nativeDetector(): Promise<Detector | null> {
  const BD = (window as any).BarcodeDetector;
  if (!BD) return null;
  try { const formats: string[] = await BD.getSupportedFormats?.() ?? []; if (formats.length && !formats.includes('qr_code')) return null; } catch { return null; }
  return new BD({ formats: ['qr_code'] });
}
/**
 * `fill`: la cámara ocupa todo el contenedor y arranca sola (pantalla de escáner).
 * `paused`: no lee códigos (mientras se muestra un resultado o se elige cuántos entran).
 */
export function Scanner({ onScan, label = 'Abrir cámara', fill = false, paused = false }: { onScan: (text: string) => void | boolean | Promise<void | boolean>; label?: string; fill?: boolean; paused?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(fill);
  const [starting, setStarting] = useState(fill);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [error, setError] = useState('');
  const last = useRef({ text: '', at: 0 });
  const settled = useRef({ id: '', at: 0 });
  const handler = useRef(onScan);
  handler.current = onScan;

  useEffect(() => {
    if (!on || !video.current) return;
    setStarting(true);
    let controls: { stop: () => void } | undefined;
    let cancelled = false;
    const emit = (text: string) => {
      const now = Date.now();
      // El QR que cambia cada 30 s es el mismo si es de la misma entrada (MC1.<entrada>.…).
      const id = text.split('.')[1] ?? text;
      if (id === settled.current.id && now - settled.current.at < 3000) { settled.current.at = now; return; }
      if (pausedRef.current) return;
      if (text === last.current.text && now - last.current.at < 3000) return;
      last.current = { text, at: now };
      void Promise.resolve(handler.current(text)).then((done) => { if (done === true) settled.current = { id, at: Date.now() }; }, () => undefined);
    };
    (async () => {
      try {
        const native = await nativeDetector();
        if (native) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
          const el = video.current!;
          el.srcObject = stream;
          await el.play();
          if (!cancelled) setStarting(false);
          let raf = 0;
          const loop = async () => {
            if (cancelled) return;
            try { const codes = await native.detect(el); if (codes[0]?.rawValue) emit(codes[0].rawValue); } catch { /* cuadro sin código */ }
            raf = window.setTimeout(loop, 120);
          };
          void loop();
          controls = { stop: () => { clearTimeout(raf); stream.getTracks().forEach((t) => t.stop()); } };
          if (cancelled) controls.stop();
          return;
        }
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        const reader = new BrowserQRCodeReader();
        controls = await reader.decodeFromVideoDevice(undefined, video.current!, (result) => {
          if (result) emit(result.getText());
        });
        if (cancelled) controls.stop();
        else setStarting(false);
      } catch {
        if (cancelled) return;
        setStarting(false);
        setError('No pudimos abrir la cámara. Revisá los permisos del navegador o usá la búsqueda por DNI.');
        setOn(false);
      }
    })();
    return () => { cancelled = true; controls?.stop(); };
  }, [on]);

  if (fill)
    return (
      <div className="absolute inset-0 bg-black">
        <video ref={video} className="h-full w-full object-cover" muted playsInline />
        {starting && on && <LoadingState label="Abriendo la cámara…" detail="Preparando el lector de QR." className="absolute inset-0 items-center bg-black text-center" />}
        <div className="pointer-events-none absolute top-1/2 left-1/2 aspect-square w-[70vmin] -translate-x-1/2 -translate-y-1/2 rounded-[24px] border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,.45)]" />
        {error && (
          <div className="absolute inset-x-4 bottom-24 rounded-[var(--radius-box)] bg-bad px-4 py-3 text-white">
            {error} <button type="button" className="ml-2 underline" onClick={() => { setError(''); setOn(true); }}>Reintentar</button>
          </div>
        )}
      </div>
    );

  return (
    <div className="flex flex-col gap-2">
      {on && (
        <div className="relative overflow-hidden rounded-[var(--radius-box)] border border-line-strong bg-black">
          <video ref={video} className="aspect-square w-full object-cover" muted playsInline />
          {starting && <LoadingState label="Abriendo la cámara…" className="absolute inset-0 items-center bg-black text-center" />}
          <div className="pointer-events-none absolute inset-[18%] rounded-[var(--radius-box)] border-2 border-chrome/80 shadow-[0_0_0_999px_rgba(0,0,0,.35)]" />
        </div>
      )}
      <Button variant={on ? 'secondary' : 'primary'} size="lg" onClick={() => { setError(''); setOn((v) => !v); }}>
        {on ? 'Cerrar cámara' : label}
      </Button>
      {error && <p className="text-sm text-bad-ink">{error}</p>}
    </div>
  );
}
