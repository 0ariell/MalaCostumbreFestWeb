/**
 * Vista previa en vivo: la web real en un iframe, con lo que se está editando.
 * Protocolo acordado con la web (no cambiarlo de un solo lado):
 *  - la web, lista, le manda al panel `{ type: 'mc-web-preview-ready' }`;
 *  - el panel le manda `{ type: 'mc-web-preview', marca, fecha }` al recibir "ready" y en cada cambio (cada ~150 ms como mucho).
 *  Siempre con `location.origin` y validando el origen al recibir.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { WebBrand, WebEvent } from '@/lib/domain/webContent';

export type Device = 'phone' | 'desktop';
const SIZE: Record<Device, { w: number; h: number }> = { phone: { w: 390, h: 844 }, desktop: { w: 1440, h: 900 } };
export const PREVIEW_THROTTLE = 150;

export function previewSrc(eventId: string) {
  return `/?fecha=${encodeURIComponent(eventId)}&editor=1`;
}

export function Preview({ eventId, marca, fecha, device, onDevice, fitHeight }: {
  eventId: string; marca: WebBrand; fecha: WebEvent; device: Device; onDevice: (d: Device) => void;
  /** En la compu la vista previa entra entera en la columna; en el celular se ajusta solo al ancho. */
  fitHeight: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const data = useRef({ marca, fecha });
  data.current = { marca, fecha };
  const lastSent = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const send = () => {
    const win = frame.current?.contentWindow;
    if (!win) return;
    lastSent.current = Date.now();
    win.postMessage({ type: 'mc-web-preview', marca: data.current.marca, fecha: data.current.fecha }, location.origin);
  };

  // "Lista": la web avisa que ya escucha. Solo se acepta de nuestro mismo origen y de este iframe.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data && typeof e.data === 'object' && e.data.type === 'mc-web-preview-ready') { setReady(true); send(); }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Cada cambio, como mucho cada 150 ms (el último siempre llega).
  useEffect(() => {
    const wait = PREVIEW_THROTTLE - (Date.now() - lastSent.current);
    if (wait <= 0) { send(); return; }
    if (!pending.current) pending.current = setTimeout(() => { pending.current = null; send(); }, wait);
  }, [marca, fecha]);
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  useEffect(() => { setReady(false); }, [eventId]);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    // Lo que entra adentro del marco (sin su relleno).
    const measure = () => {
      const cs = getComputedStyle(el);
      setBox({ w: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), h: el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const size = SIZE[device];
  const scale = box.w ? Math.min(1, box.w / size.w, fitHeight && box.h ? box.h / size.h : Infinity) : 0;
  return (
    <div className="ew-preview">
      <div className="ew-preview-bar">
        <div className="ew-seg ew-seg-sm" role="group" aria-label="Ver como">
          {(['phone', 'desktop'] as const).map((d) => (
            <button key={d} type="button" aria-pressed={device === d} className="ew-seg-btn" onClick={() => onDevice(d)}>
              <Icon name={d === 'phone' ? 'phone' : 'monitor'} size={16} />{d === 'phone' ? 'Celular' : 'Computadora'}
            </button>
          ))}
        </div>
        <span className="ew-preview-note">{ready ? 'En vivo: así quedaría con tus cambios' : 'La web como está ahora'}</span>
      </div>
      <div ref={stage} className="ew-stage" data-device={device} data-fit={fitHeight || undefined}>
        <div className="ew-screen" data-device={device} style={{ width: size.w * scale, height: size.h * scale }}>
          <iframe ref={frame} key={eventId} src={previewSrc(eventId)} title="Vista previa de la web"
            style={{ width: size.w, height: size.h, transform: `scale(${scale})` }} onLoad={() => send()} />
        </div>
      </div>
    </div>
  );
}
