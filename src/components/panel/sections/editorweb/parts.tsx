/** Piezas chicas del editor de la web: bloques plegables, subir fotos/videos, flechas y colores. */
import { useId, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { webContent } from '@/lib/data/supabase/webContent';

/** Subir / Bajar / Quitar de un elemento de una lista. */
export function RowTools({ name, index, count, onMove, onRemove }: { name: string; index: number; count: number; onMove: (to: number) => void; onRemove?: () => void }) {
  return (
    <div className="ew-tools">
      <button type="button" className="ew-tool" aria-label={`Subir ${name}`} disabled={index === 0} onClick={() => onMove(index - 1)}><Icon name="arrowUp" size={18} /></button>
      <button type="button" className="ew-tool" aria-label={`Bajar ${name}`} disabled={index === count - 1} onClick={() => onMove(index + 1)}><Icon name="arrowDown" size={18} /></button>
      {onRemove && <button type="button" className="ew-tool ew-tool-danger" aria-label={`Quitar ${name}`} onClick={onRemove}><Icon name="trash" size={18} /></button>}
    </div>
  );
}

type Kind = 'image' | 'video';
const ACCEPT: Record<Kind, string> = { image: 'image/jpeg,image/png,image/webp,image/avif', video: 'video/mp4,video/webm' };

/**
 * Botón para subir una o varias fotos (o un video) desde el celular. Las fotos se achican solas (`maxSide`).
 * Muestra "Subiendo…" con una barra mientras sube y el error en palabras si falla.
 */
export function UploadButton({ kind, maxSide = 1600, multiple, label, onUploaded, variant = 'secondary' }: {
  kind: Kind; maxSide?: number; multiple?: boolean; label: string; onUploaded: (url: string) => void; variant?: 'secondary' | 'primary';
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ n: number; of: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function pick(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files];
    setError(null);
    for (let i = 0; i < list.length; i++) {
      setBusy({ n: i + 1, of: list.length });
      const f = list[i];
      if (kind === 'video' && f.size > 25 * 1024 * 1024) { setError('El video pesa más de 25 MB. Probá con uno más corto.'); continue; }
      const r = await webContent.upload(f, maxSide);
      if (r.ok) onUploaded(r.value); else setError(list.length > 1 ? `${f.name}: ${r.error}` : r.error);
    }
    setBusy(null);
    if (input.current) input.current.value = '';
  }
  return (
    <div className="ew-upload">
      <label className={`ew-upload-btn ${variant === 'primary' ? 'is-primary' : ''}`} aria-disabled={!!busy || undefined}>
        <input ref={input} type="file" accept={ACCEPT[kind]} multiple={multiple} disabled={!!busy} className="sr-only" onChange={(e) => void pick(e.target.files)} />
        <Icon name={busy ? 'upload' : kind === 'video' ? 'upload' : 'image'} size={18} />
        <span>{busy ? (busy.of > 1 ? `Subiendo ${busy.n} de ${busy.of}…` : 'Subiendo…') : label}</span>
      </label>
      {busy && <span className="ew-upload-bar" role="progressbar" aria-label="Subiendo el archivo" />}
      {error && <p role="alert" className="ew-error">{error}</p>}
    </div>
  );
}

/** Color con muestra (abre el selector del celular) y el código para escribirlo o pegarlo. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  // Si el valor cambia desde afuera (un tema armado), el campo de texto lo sigue.
  if (shown !== value) { setShown(value); setText(value); }
  const commit = (v: string) => {
    const hex = v.trim().startsWith('#') ? v.trim() : `#${v.trim()}`;
    if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
  };
  return (
    <div className="ew-color">
      <label htmlFor={id} className="ew-label">{label}</label>
      <div className="ew-color-row">
        <span className="ew-swatch" style={{ background: value }}>
          <input type="color" value={value} aria-label={`Elegir ${label.toLowerCase()}`} onChange={(e) => onChange(e.target.value.toLowerCase())} />
        </span>
        <input id={id} className="input code" value={text} maxLength={7} spellCheck={false} autoCapitalize="off" autoComplete="off"
          onChange={(e) => { setText(e.target.value); commit(e.target.value); }} onBlur={() => setText(value)} />
      </div>
    </div>
  );
}

/**
 * Campo de texto del editor con su límite (el mismo que acepta la web).
 * `target`: qué es en la vista previa (la web lo resalta al enfocarlo y, al tocarlo allá, se enfoca acá).
 * `aside`: a la derecha del rótulo (ej. "Por defecto").
 */
export function TextField({ label, value, onChange, max, hint, multiline, placeholder, prefix, target, aside }: {
  label: string; value: string; onChange: (v: string) => void; max: number; hint?: ReactNode; multiline?: boolean; placeholder?: string; prefix?: string;
  target?: string; aside?: ReactNode;
}) {
  const id = useId();
  const near = value.length > max * 0.85;
  return (
    <div className="ew-field" data-target={target}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <label htmlFor={id} className="ew-label">{label}</label>
        <span className="flex shrink-0 items-center gap-2">
          {near && <span className="ew-count num" aria-live="polite">{value.length}/{max}</span>}
          {aside}
        </span>
      </div>
      {multiline
        ? <textarea id={id} className="input ew-textarea" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        : prefix
          ? <div className="ew-prefix"><span aria-hidden>{prefix}</span><input id={id} className="input" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></div>
          : <input id={id} className="input" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
      {hint && <p className="ew-hint">{hint}</p>}
    </div>
  );
}
