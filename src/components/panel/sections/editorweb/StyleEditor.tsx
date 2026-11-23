/** Estilo de la web: temas armados como punto de partida y los ajustes (colores, fuente, botones, fondo). */
import { useId } from 'react';
import { Icon } from '@/components/ui/Icon';
import { TITLE_FONTS, inkOn, themeWarnings, type BackgroundKind, type ButtonShape, type WebTheme } from '@/lib/domain/webContent';
import { PRESETS, presetOf } from './model';
import { ColorField, UploadButton } from './parts';

const SHAPES: { value: ButtonShape; label: string; radius: string }[] = [
  { value: 'pill', label: 'Redondos', radius: '999px' },
  { value: 'rounded', label: 'Suaves', radius: '10px' },
  { value: 'square', label: 'Rectos', radius: '3px' },
];
const BACKGROUNDS: { value: BackgroundKind; label: string }[] = [
  { value: 'color', label: 'Color' },
  { value: 'image', label: 'Foto' },
  { value: 'video', label: 'Video' },
];
const fontVar = (id: string) => ({ fontFamily: `var(--font-title-${id}, inherit)` });

/** `onChange` recibe una función: una foto que termina de subir no pisa lo que se cambió mientras subía. */
export function StyleEditor({ theme, onChange }: { theme: WebTheme; onChange: (fn: (t: WebTheme) => WebTheme) => void }) {
  const set = (patch: Partial<WebTheme>) => onChange((t) => ({ ...t, ...patch }));
  const setBg = (patch: Partial<WebTheme['background']>) => onChange((t) => ({ ...t, background: { ...t.background, ...patch } }));
  const n = useId();
  const current = presetOf(theme);
  const warnings = themeWarnings(theme);
  return (
    <div className="flex flex-col gap-6">
      <fieldset className="ew-fieldset">
        <legend className="ew-label">Temas armados</legend>
        <p className="ew-hint -mt-1 mb-3">Elegí uno para empezar y después ajustalo. La foto o el video de fondo no cambian.</p>
        <div className="ew-presets">
          {PRESETS.map((p) => (
            <label key={p.id} className="ew-preset">
              <input type="radio" name={`${n}preset`} checked={current === p.id} onChange={() => set(p.theme)} />
              <span className="ew-preset-art" style={{ background: p.theme.bg, color: inkOn(p.theme.bg) }} aria-hidden>
                <span className="ew-preset-title" style={fontVar(p.theme.titleFont)}>Mala Costumbre</span>
                <span className="ew-preset-row">
                  <span className="ew-preset-btn" style={{ background: p.theme.primary, color: inkOn(p.theme.primary), borderRadius: SHAPES.find((s) => s.value === p.theme.buttonShape)!.radius }}>Comprar</span>
                  <span className="ew-preset-dot" style={{ background: p.theme.accent }} />
                </span>
              </span>
              <span className="ew-preset-name">{p.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 min-[420px]:grid-cols-3">
        <ColorField label="Fondo" value={theme.bg} onChange={(bg) => set({ bg })} />
        <ColorField label="Principal" value={theme.primary} onChange={(primary) => set({ primary })} />
        <ColorField label="Acento" value={theme.accent} onChange={(accent) => set({ accent })} />
      </div>
      <p className="ew-hint -mt-3">Principal: botones y la cinta de géneros. Acento: lo que destaca, como "Quedan pocas".</p>
      {warnings.length > 0 && (
        <div className="ew-warn" role="status">
          <Icon name="alert" size={18} />
          <div><p className="font-semibold">Ojo, así puede no leerse bien</p><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>
        </div>
      )}

      <fieldset className="ew-fieldset">
        <legend className="ew-label">Letra de los títulos</legend>
        <div className="ew-fonts">
          {TITLE_FONTS.map((f) => (
            <label key={f.id} className="ew-chip-option">
              <input type="radio" name={`${n}font`} checked={theme.titleFont === f.id} onChange={() => set({ titleFont: f.id })} />
              <span style={fontVar(f.id)}>{f.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="ew-fieldset">
        <legend className="ew-label">Forma de los botones</legend>
        <div className="ew-seg" role="presentation">
          {SHAPES.map((s) => (
            <label key={s.value} className="ew-seg-option">
              <input type="radio" name={`${n}shape`} checked={theme.buttonShape === s.value} onChange={() => set({ buttonShape: s.value })} />
              <span className="ew-shape-sample" style={{ borderRadius: s.radius }} aria-hidden />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="ew-fieldset">
        <legend className="ew-label">Fondo de la web</legend>
        <div className="ew-seg">
          {BACKGROUNDS.map((b) => (
            <label key={b.value} className="ew-seg-option">
              <input type="radio" name={`${n}bg`} checked={theme.background.kind === b.value} onChange={() => setBg({ kind: b.value, url: b.value === theme.background.kind ? theme.background.url : '' })} />
              <span>{b.label}</span>
            </label>
          ))}
        </div>
        {theme.background.kind !== 'color' && (
          <div className="mt-4 flex flex-col gap-4">
            {theme.background.url
              ? <div className="ew-media">
                  {theme.background.kind === 'image'
                    ? <img src={theme.background.url} alt="Fondo elegido" />
                    : <video src={theme.background.url} muted loop playsInline autoPlay aria-label="Video de fondo elegido" />}
                  <button type="button" className="ew-media-remove" onClick={() => setBg({ url: '' })}><Icon name="trash" size={16} />Quitar</button>
                </div>
              : <p className="ew-hint">{theme.background.kind === 'image' ? 'Subí una foto: se achica sola para que cargue rápido.' : 'Subí un MP4 o WEBM de hasta 25 MB. Conviene que sea corto, unos 15 segundos, y sin texto encima.'}</p>}
            <UploadButton kind={theme.background.kind} maxSide={2000} label={theme.background.url ? (theme.background.kind === 'image' ? 'Cambiar la foto' : 'Cambiar el video') : (theme.background.kind === 'image' ? 'Subir foto de fondo' : 'Subir video de fondo')} onUploaded={(url) => setBg({ url })} />
            <div className="ew-field">
              <label className="ew-label flex justify-between" htmlFor={`${n}dim`}><span>Oscurecido</span><span className="num text-muted">{theme.background.dim}%</span></label>
              <input id={`${n}dim`} type="range" min={0} max={80} step={5} value={theme.background.dim} className="ew-range" onChange={(e) => setBg({ dim: Number(e.target.value) })} />
              <p className="ew-hint">Más oscuro = el texto se lee mejor arriba de la foto o el video.</p>
            </div>
          </div>
        )}
      </fieldset>
    </div>
  );
}
