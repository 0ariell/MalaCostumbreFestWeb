/**
 * Punto de enfoque de una foto o video: se ve entera y se toca la parte que tiene que quedar siempre a la vista cuando
 * la web la recorta (fondo de pantalla, foto cuadrada del lineup). Con el teclado, flechas (de a 5 %) e Inicio = centro.
 * Se guarda como `focal: {x, y}` en %; "Centrar" lo saca (la web vuelve al centro de siempre).
 */
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import type { Focal } from '@/lib/domain/webContent';

export function FocalPicker({ src, kind = 'image', value, onChange, label, crop }: {
  src: string; kind?: 'image' | 'video'; value?: Focal; onChange: (f: Focal | undefined) => void; label: string;
  /** Cómo la recorta la web, para mostrar el resultado al lado (ej. '1 / 1' para el lineup, '9 / 16' para el fondo del celular). */
  crop: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const f = value ?? { x: 50, y: 50 };
  const set = (x: number, y: number) => onChange({ x: Math.max(0, Math.min(100, Math.round(x))), y: Math.max(0, Math.min(100, Math.round(y))) });
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current!.getBoundingClientRect();
    set(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
    if (d[e.key]) { e.preventDefault(); set(f.x + d[e.key][0], f.y + d[e.key][1]); }
    if (e.key === 'Home') { e.preventDefault(); onChange(undefined); }
  };
  const pos = `${f.x}% ${f.y}%`;
  const media = (cls: string, style?: object) => kind === 'video'
    ? <video src={src} muted playsInline preload="metadata" className={cls} style={style} aria-hidden />
    : <img src={src} alt="" className={cls} style={style} draggable={false} />;
  return (
    <div className="ew-focal">
      <div className="ew-focal-row">
        <div ref={box} className="ew-focal-pick" role="slider" tabIndex={0} aria-label={label}
          aria-valuetext={value ? `Centro en ${f.x} % horizontal y ${f.y} % vertical` : 'Centro de la imagen'}
          aria-valuenow={f.x} aria-valuemin={0} aria-valuemax={100}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }}
          onPointerMove={(e) => { if (e.buttons) pick(e); }} onKeyDown={keys}>
          {media('ew-focal-media')}
          <span className="ew-focal-dot" style={{ left: `${f.x}%`, top: `${f.y}%` }} aria-hidden />
        </div>
        <div className="ew-focal-result" style={{ aspectRatio: crop }} aria-hidden>{media('ew-focal-crop', { objectPosition: pos })}</div>
      </div>
      <p className="ew-hint">Tocá la parte que tiene que verse siempre. A la derecha, cómo queda recortada.
        {value && <> <button type="button" className="ew-link" onClick={() => onChange(undefined)}>Centrar</button></>}</p>
    </div>
  );
}
