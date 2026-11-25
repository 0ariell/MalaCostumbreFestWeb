/**
 * Vista previa en vivo: la web real en un iframe, con lo que se está editando, y selección en los dos sentidos.
 * Protocolo acordado con la web (no cambiarlo de un solo lado; está documentado en src/lib/domain/webContent.ts):
 *  - la web, lista, manda `mc-web-preview-ready`; el panel responde `mc-web-preview {marca, fecha}` y lo repite en cada
 *    cambio (cada ~150 ms como mucho);
 *  - la web manda `mc-web-select {target}` (tocaron algo), `mc-web-edit {target, value}` (texto editado ahí mismo)
 *    y `mc-web-undo {redo}` (Ctrl/Cmd+Z con el foco adentro);
 *  - el panel manda `mc-web-focus {target}` (la web va hasta eso y lo resalta).
 *  Siempre con `location.origin`, y al recibir se valida el origen y que venga de este iframe.
 */
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { Icon } from '@/components/ui/Icon';
import { LoadingState } from '@/components/ui/LoadingState';
import { isEditTarget, type WebBrand, type WebEvent } from '@/lib/domain/webContent';

export type Device = 'phone' | 'desktop';
const SIZE: Record<Device, { w: number; h: number }> = { phone: { w: 390, h: 844 }, desktop: { w: 1440, h: 900 } };
export const PREVIEW_THROTTLE = 150;

export function previewSrc(eventId: string) {
  return `/?fecha=${encodeURIComponent(eventId)}&editor=1`;
}

export interface PreviewApi { focus: (target: string) => void }

export function Preview({ eventId, marca, fecha, device, fitHeight, onSelect, onEdit, onUndo, ref }: {
  eventId: string; marca: WebBrand; fecha: WebEvent; device: Device;
  /** En la compu (y a pantalla completa en el celular) la vista previa entra entera; si no, se ajusta solo al ancho. */
  fitHeight: boolean;
  onSelect: (target: string) => void; onEdit: (target: string, value: string) => void; onUndo: (redo: boolean) => void;
  ref?: Ref<PreviewApi>;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const data = useRef({ marca, fecha });
  data.current = { marca, fecha };
  const handlers = useRef({ onSelect, onEdit, onUndo });
  handlers.current = { onSelect, onEdit, onUndo };
  const lastSent = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const post = (msg: Record<string, unknown>) => frame.current?.contentWindow?.postMessage(msg, location.origin);
  const send = () => {
    if (!frame.current?.contentWindow) return;
    lastSent.current = Date.now();
    post({ type: 'mc-web-preview', marca: data.current.marca, fecha: data.current.fecha });
  };
  const lastFocus = useRef<{ t: string; at: number }>({ t: '', at: 0 });
  useImperativeHandle(ref, () => ({
    focus(target: string) {
      // El mismo foco seguido (tipear en un campo) no vuelve a mover la vista previa.
      const now = Date.now();
      if (lastFocus.current.t === target && now - lastFocus.current.at < 1500) { lastFocus.current.at = now; return; }
      lastFocus.current = { t: target, at: now };
      post({ type: 'mc-web-focus', target });
    },
  }), []);

  // Mensajes de la web: solo de nuestro mismo origen y de este iframe.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'mc-web-preview-ready') { setReady(true); send(); }
      else if (d.type === 'mc-web-select' && isEditTarget(d.target)) { lastFocus.current = { t: d.target, at: Date.now() }; handlers.current.onSelect(d.target); }
      else if (d.type === 'mc-web-edit' && isEditTarget(d.target) && typeof d.value === 'string') handlers.current.onEdit(d.target, d.value.slice(0, 300));
      else if (d.type === 'mc-web-undo') handlers.current.onUndo(!!d.redo);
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
        <span className="ew-preview-note" role="status">{ready ? <><i className="ew-live" aria-hidden />En vivo: así quedaría con tus cambios</> : 'Cargando la vista previa…'}</span>
        <span className="ew-preview-tip"><Icon name="edit" size={15} />Tocá algo de la web para editarlo</span>
      </div>
      <div ref={stage} className="ew-stage relative" data-device={device} data-fit={fitHeight || undefined} aria-busy={!ready}>
        {!ready && <LoadingState label="Abriendo la vista previa…" className="pointer-events-none absolute inset-0 z-10 items-center bg-bg text-center" />}
        <div className="ew-screen" data-device={device} style={{ width: size.w * scale, height: size.h * scale }}>
          <iframe ref={frame} key={eventId} src={previewSrc(eventId)} title="Vista previa de la web"
            style={{ width: size.w, height: size.h, transform: `scale(${scale})` }} onLoad={() => send()} />
        </div>
      </div>
    </div>
  );
}

/** Celular / Computadora. */
export function DeviceSwitch({ device, onDevice }: { device: Device; onDevice: (d: Device) => void }) {
  return (
    <div className="ew-seg ew-seg-sm" role="group" aria-label="Ver como">
      {(['phone', 'desktop'] as const).map((d) => (
        <button key={d} type="button" aria-pressed={device === d} className="ew-seg-btn" onClick={() => onDevice(d)} title={d === 'phone' ? 'Celular' : 'Computadora'}>
          <Icon name={d === 'phone' ? 'phone' : 'monitor'} size={16} /><span className="ew-seg-label">{d === 'phone' ? 'Celular' : 'Computadora'}</span>
        </button>
      ))}
    </div>
  );
}
