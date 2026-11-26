import type { SiteIdentity } from '@/config/siteIdentity';
import { MAX_VISUAL_CSS, readVisualCss } from '@/lib/domain/visualCss';
import { TextField, UploadButton } from './parts';

const FILES = [
  ['coverLogo', 'Logo de portada'], ['loadingLogo', 'Logo de carga'],
  ['favicon', 'Icono de la pestaña'], ['shareImage', 'Imagen para compartir'],
] as const;
const CSS_FIELDS = [['headerCss', 'CSS del encabezado'], ['accessCss', 'CSS del botón de cuenta'], ['footerCss', 'CSS del pie']] as const;

export function BrandIdentityFields({ identity, onChange }: {
  identity: SiteIdentity; onChange: <K extends keyof SiteIdentity>(key: K, value: SiteIdentity[K]) => void;
}) {
  return <>
    <TextField target="marca.name" label="Nombre de la marca" value={identity.name} max={80} onChange={(v) => onChange('name', v)} />
    <TextField target="marca.tagline" label="Frase de marca" value={identity.tagline} max={160} onChange={(v) => onChange('tagline', v)}
      hint="Se usa en la portada si la fecha no tiene una frase propia." />
    <TextField target="marca.description" label="Descripción para búsquedas y redes" value={identity.description} max={300}
      multiline onChange={(v) => onChange('description', v)} />
    <TextField target="marca.footer" label="Texto del pie" value={identity.footer} max={300} multiline onChange={(v) => onChange('footer', v)} />
    <details className="ew-visual-disclosure">
      <summary>Encabezado</summary>
      <label className="ew-visual-field">Altura del logo del encabezado (px)
        <input className="input" type="number" min="16" max="54" value={identity.headerLogoHeight}
          onChange={(e) => { if (Number.isFinite(e.target.valueAsNumber)) onChange('headerLogoHeight', e.target.valueAsNumber); }} />
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={identity.showName} onChange={(e) => onChange('showName', e.target.checked)} />Mostrar el nombre</label>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={identity.showMark} onChange={(e) => onChange('showMark', e.target.checked)} />Mostrar la estrella cuando no hay logo</label>
    </details>
    <details className="ew-visual-disclosure">
      <summary>Logos, icono e imagen para compartir</summary>
      {FILES.map(([key, label]) => <div key={key} className="ew-field" data-target={`marca.${key}`}>
        <span className="ew-label">{label}</span>
        {identity[key] && <div className="ew-logo"><img src={identity[key]} alt={label} className="max-h-20 object-contain" />
          <button type="button" className="ew-media-remove" onClick={() => onChange(key, '')}>Quitar {label.toLowerCase()}</button></div>}
        <UploadButton kind="image" maxSide={key === 'favicon' ? 128 : 1600} label={identity[key] ? `Cambiar ${label.toLowerCase()}` : `Subir ${label.toLowerCase()}`}
          onUploaded={(v) => onChange(key, v)} />
      </div>)}
    </details>
    <details className="ew-visual-disclosure">
      <summary>CSS de la marca</summary>
      {CSS_FIELDS.map(([key, label]) => {
        const invalid = readVisualCss(identity[key]).invalid;
        return <div key={key}>
          <TextField label={label} value={identity[key]} max={MAX_VISUAL_CSS} multiline onChange={(v) => onChange(key, v)}
            placeholder="padding-inline: 24px;" />
          {invalid.length > 0 && <p className="ew-error">Revisá estas declaraciones: {invalid.join(', ')}.</p>}
        </div>;
      })}
    </details>
  </>;
}
