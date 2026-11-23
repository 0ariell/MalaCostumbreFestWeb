/**
 * Estilo de la web: temas armados, paletas (desde el flyer, una foto o un color), colores, letra con su vibra, botones y fondo.
 * En una fecha (`base` = el estilo de la marca), cada ajuste dice si viene "De la marca" o está "Cambiado para esta fecha",
 * con "Volver al de la marca". Todas las propuestas salen chequeadas con `themeWarnings`.
 */
import { useId, useRef, useState } from 'react';
import { EIcon as Icon } from './icons';
import { TITLE_FONTS, inkOn, themeWarnings, type BackgroundKind, type ButtonShape, type TitleFont, type WebTheme } from '@/lib/domain/webContent';
import { PRESETS, presetOf } from './model';
import { applyProposal, colorsFromImage, proposalsFromColor, proposalsFromColors, type Proposal } from './palette';
import { ColorField, UploadButton } from './parts';
import { FocalPicker } from './FocalPicker';

const SHAPES: { value: ButtonShape; label: string; radius: string }[] = [
  { value: 'pill', label: 'Redondos', radius: '999px' },
  { value: 'rounded', label: 'Suaves', radius: '10px' },
  { value: 'square', label: 'Rectos', radius: '3px' },
];
const radiusOf = (s: ButtonShape) => SHAPES.find((x) => x.value === s)!.radius;
const BACKGROUNDS: { value: BackgroundKind; label: string }[] = [
  { value: 'color', label: 'Color' },
  { value: 'image', label: 'Foto' },
  { value: 'video', label: 'Video' },
];
/** La letra de los títulos con su vibra: se elige por cómo se siente, no por el nombre. */
export const FONT_VIBES: Record<TitleFont, string> = {
  archivo: 'De siempre', anton: 'Perreo pesado', bebas: 'Cartel de boliche', unbounded: 'Club del futuro', syne: 'Club minimal', dela: 'Graffiti grueso',
};
const fontVar = (id: string) => ({ fontFamily: `var(--font-title-${id}, inherit)` });
const fontName = (id: TitleFont) => TITLE_FONTS.find((f) => f.id === id)!.label.replace(/ \(.*\)$/, '');

/** Mini web: fondo, cinta de géneros (principal), título con la letra, botón blanco con la forma y el acento. */
export function ThemeMini({ t, font, shape }: { t: { bg: string; primary: string; accent: string }; font: TitleFont; shape: ButtonShape }) {
  const ink = inkOn(t.bg) === '#000000' ? '#111111' : '#f1edfa';
  return (
    <span className="ew-mini" style={{ background: t.bg, color: ink }} aria-hidden>
      <span className="ew-mini-ribbon" style={{ background: t.primary, color: inkOn(t.primary) }}>Perreo ✦ Reggaeton ✦</span>
      <span className="ew-mini-title" style={fontVar(font)}>Sáb 28 · Sucht</span>
      <span className="ew-mini-row">
        <span className="ew-mini-btn" style={{ borderRadius: radiusOf(shape), background: inkOn(t.bg) === '#000000' ? '#111111' : '#ffffff', color: inkOn(t.bg) === '#000000' ? '#ffffff' : '#000000' }}>Comprar</span>
        <span className="ew-mini-accent" style={{ color: t.accent }}>Quedan 5</span>
      </span>
    </span>
  );
}

type Key = Exclude<keyof WebTheme, 'background'> | 'background';

export function StyleEditor({ theme, base, onChange, cover }: {
  theme: WebTheme;
  /** En una fecha: el estilo de la marca (de ahí sale "De la marca" / "Cambiado para esta fecha"). */
  base?: WebTheme;
  /** `onChange` recibe una función: una foto que termina de subir no pisa lo que se cambió mientras subía. */
  onChange: (fn: (t: WebTheme) => WebTheme, key?: string) => void;
  /** Portada de la fecha (Datos del evento): para "Sacar colores del flyer". */
  cover?: string | null;
}) {
  const set = (patch: Partial<WebTheme>, key?: string) => onChange((t) => ({ ...t, ...patch }), key);
  const setBg = (patch: Partial<WebTheme['background']>) => onChange((t) => ({ ...t, background: { ...t.background, ...patch } }));
  const n = useId();
  const current = presetOf(theme);
  const warnings = themeWarnings(theme);
  const own = (k: Key) => !!base && JSON.stringify(theme[k]) !== JSON.stringify(base[k]);
  const reset = (...keys: Key[]) => base && onChange((t) => ({ ...t, ...Object.fromEntries(keys.map((k) => [k, base[k]])) }));
  const ownCount = base ? (['bg', 'primary', 'accent', 'titleFont', 'buttonShape', 'background'] as Key[]).filter(own).length : 0;
  /** "De la marca" / "Cambiado para esta fecha · Volver al de la marca" (solo en una fecha). */
  const origin = (...keys: Key[]) => !base ? null : keys.some(own)
    ? <span className="ew-origin" data-own><span className="ew-tag">Cambiado para esta fecha</span><button type="button" className="ew-link" onClick={() => reset(...keys)}>Volver al de la marca</button></span>
    : <span className="ew-origin"><span className="ew-tag ew-tag-off">De la marca</span></span>;

  return (
    <div className="flex flex-col gap-7">
      {base && (
        <div className="ew-inherit" role="status">
          <p>{ownCount ? <>Esta fecha cambia <b>{ownCount === 1 ? '1 ajuste' : `${ownCount} ajustes`}</b> del estilo de la marca. Lo demás sigue a la marca.</> : <>Esta fecha usa el estilo de <b>Toda la marca</b>. Lo que cambies acá vale solo para esta fecha.</>}</p>
          {ownCount > 0 && <button type="button" className="ew-link" onClick={() => reset('bg', 'primary', 'accent', 'titleFont', 'buttonShape', 'background')}>Volver todo a la marca</button>}
        </div>
      )}

      <fieldset className="ew-fieldset" data-target="estilo.temas">
        <legend className="ew-label">Temas armados</legend>
        <p className="ew-hint -mt-1 mb-3">Un punto de partida: colores, letra y botones. La foto o el video de fondo no cambian.</p>
        <div className="ew-presets">
          {PRESETS.map((p) => (
            <label key={p.id} className="ew-preset">
              <input type="radio" name={`${n}preset`} checked={current === p.id} onChange={() => set(p.theme)} />
              <ThemeMini t={p.theme} font={p.theme.titleFont} shape={p.theme.buttonShape} />
              <span className="ew-preset-name">{p.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Palettes theme={theme} cover={cover} onPick={(p) => onChange((t) => applyProposal(t, p))} />

      <section className="flex flex-col gap-3" data-target="estilo.colores" aria-labelledby={`${n}colors`}>
        <div className="ew-row-head"><h3 id={`${n}colors`} className="ew-label">Colores</h3>{origin('bg', 'primary', 'accent')}</div>
        <div className="grid gap-4 min-[420px]:grid-cols-3">
          <ColorField label="Fondo" value={theme.bg} onChange={(bg) => set({ bg }, 'estilo.bg')} />
          <ColorField label="Principal" value={theme.primary} onChange={(primary) => set({ primary }, 'estilo.primary')} />
          <ColorField label="Acento" value={theme.accent} onChange={(accent) => set({ accent }, 'estilo.accent')} />
        </div>
        <p className="ew-hint">Principal: la cinta de géneros, lo elegido y los detalles. Acento: lo que destaca, como "Quedan pocas".</p>
        {warnings.length > 0 && (
          <div className="ew-warn" role="status">
            <Icon name="alert" size={18} />
            <div><p className="font-semibold">Ojo, así puede no leerse bien</p><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>
          </div>
        )}
      </section>

      <fieldset className="ew-fieldset" data-target="estilo.letra">
        <legend className="ew-row-head w-full"><span className="ew-label">Letra de los títulos</span>{origin('titleFont')}</legend>
        <div className="ew-fonts">
          {TITLE_FONTS.map((f) => (
            <label key={f.id} className="ew-font">
              <input type="radio" name={`${n}font`} checked={theme.titleFont === f.id} onChange={() => set({ titleFont: f.id })} />
              <span className="ew-font-sample" style={fontVar(f.id)} aria-hidden>Sáb 28</span>
              <span className="ew-font-vibe">{FONT_VIBES[f.id]}</span>
              <span className="ew-font-name">{fontName(f.id)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="ew-fieldset" data-target="estilo.botones">
        <legend className="ew-row-head w-full"><span className="ew-label">Forma de los botones</span>{origin('buttonShape')}</legend>
        <div className="ew-seg">
          {SHAPES.map((s) => (
            <label key={s.value} className="ew-seg-option">
              <input type="radio" name={`${n}shape`} checked={theme.buttonShape === s.value} onChange={() => set({ buttonShape: s.value })} />
              <span className="ew-shape-sample" style={{ borderRadius: s.radius }} aria-hidden />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="ew-fieldset" data-target="estilo.fondo">
        <legend className="ew-row-head w-full"><span className="ew-label">Fondo de la web</span>{origin('background')}</legend>
        <div className="ew-seg">
          {BACKGROUNDS.map((b) => (
            <label key={b.value} className="ew-seg-option">
              <input type="radio" name={`${n}bg`} checked={theme.background.kind === b.value} onChange={() => setBg({ kind: b.value, url: b.value === theme.background.kind ? theme.background.url : '', focal: undefined })} />
              <span>{b.label}</span>
            </label>
          ))}
        </div>
        {theme.background.kind !== 'color' && (
          <div className="mt-4 flex flex-col gap-4">
            {theme.background.url
              ? <div className="flex flex-col gap-2">
                  <FocalPicker src={theme.background.url} kind={theme.background.kind} value={theme.background.focal} crop="9 / 16"
                    label="Centro del fondo" onChange={(focal) => setBg({ focal })} />
                  <button type="button" className="ew-link self-start" onClick={() => setBg({ url: '', focal: undefined })}>Quitar {theme.background.kind === 'image' ? 'la foto' : 'el video'}</button>
                </div>
              : <p className="ew-hint">{theme.background.kind === 'image' ? 'Subí una foto: se achica sola para que cargue rápido.' : 'Subí un MP4 o WEBM de hasta 25 MB. Conviene que sea corto, unos 15 segundos, y sin texto encima.'}</p>}
            <UploadButton kind={theme.background.kind} maxSide={2000} label={theme.background.url ? (theme.background.kind === 'image' ? 'Cambiar la foto' : 'Cambiar el video') : (theme.background.kind === 'image' ? 'Subir foto de fondo' : 'Subir video de fondo')} onUploaded={(url) => setBg({ url, focal: undefined })} />
            <div className="ew-field">
              <label className="ew-label flex justify-between" htmlFor={`${n}dim`}><span>Oscurecido</span><span className="num text-muted">{theme.background.dim}%</span></label>
              <input id={`${n}dim`} type="range" min={0} max={80} step={5} value={theme.background.dim} className="ew-range" onChange={(e) => onChange((t) => ({ ...t, background: { ...t.background, dim: Number(e.target.value) } }), 'estilo.dim')} />
              <p className="ew-hint">Más oscuro = el texto se lee mejor arriba de la foto o el video.</p>
            </div>
          </div>
        )}
      </fieldset>
    </div>
  );
}

/** Paletas: desde el flyer de la fecha, una foto (no se sube: se lee en el celular) o un color. */
function Palettes({ theme, cover, onPick }: { theme: WebTheme; cover?: string | null; onPick: (p: Proposal) => void }) {
  const [colors, setColors] = useState<string[] | null>(null);
  const [seed, setSeed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const read = async (src: string | Blob) => {
    setBusy(true); setError(null);
    try {
      const c = await colorsFromImage(src);
      if (!c.length) throw new Error('vacía');
      setColors(c); setSeed(null);
    } catch {
      setError('No pudimos leer los colores de esa imagen. Probá con otra foto del celular.');
    }
    setBusy(false);
  };
  const proposals = seed ? proposalsFromColor(seed) : colors ? proposalsFromColors(colors) : [];
  return (
    <section className="ew-palettes" data-target="estilo.paleta" aria-labelledby="ew-pal-title">
      <div className="flex items-start gap-3">
        <span className="ew-palettes-icon" aria-hidden><Icon name="palette" size={20} /></span>
        <div className="min-w-0">
          <h3 id="ew-pal-title" className="ew-label">Sacar colores del flyer</h3>
          <p className="ew-hint">Elegí una imagen y te armamos combinaciones que se leen bien. También podés partir de un color.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {cover && <button type="button" className="ew-chip-btn" disabled={busy} onClick={() => void read(cover)}><Icon name="image" size={17} />Del flyer de la fecha</button>}
        <label className="ew-chip-btn" aria-disabled={busy || undefined}>
          <input ref={file} type="file" accept="image/*" className="sr-only" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); if (file.current) file.current.value = ''; }} />
          <Icon name="upload" size={17} />{cover ? 'Otra foto' : 'Elegir una foto'}
        </label>
        <label className="ew-chip-btn">
          <input type="color" className="ew-chip-color" value={seed ?? theme.primary} aria-label="Partir de un color" onChange={(e) => setSeed(e.target.value.toLowerCase())} />
          <span className="ew-chip-dot" style={{ background: seed ?? theme.primary }} aria-hidden />Desde un color
        </label>
      </div>
      {busy && <p className="ew-hint" role="status">Leyendo los colores…</p>}
      {error && <p className="ew-error" role="alert">{error}</p>}
      {colors && (
        <div className="ew-extracted">
          <span className="ew-hint">Colores de la imagen · tocá uno para partir de ese</span>
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => <button key={c} type="button" className="ew-extracted-dot" aria-pressed={seed === c} style={{ background: c }} aria-label={`Partir de ${c}`} onClick={() => setSeed(seed === c ? null : c)} />)}
          </div>
        </div>
      )}
      {proposals.length > 0 && (
        <ul className="ew-proposals" aria-label="Combinaciones propuestas">
          {proposals.map((p) => (
            <li key={p.id}>
              <button type="button" className="ew-proposal" onClick={() => onPick(p)} aria-label={`Usar la combinación ${p.label}`}>
                <ThemeMini t={p} font={theme.titleFont} shape={theme.buttonShape} />
                <span className="ew-proposal-name">{p.label}<span className="ew-dots" aria-hidden>{[p.bg, p.primary, p.accent].map((c, i) => <i key={i} style={{ background: c }} />)}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
