/**
 * Los ajustes de cada parte de la página (lo que se ve al entrar a una fila del esquema).
 * Una sola fuente para la columna de la compu y para la hoja de abajo del celular.
 */
import { useState, type ReactNode } from 'react';
import { EIcon as Icon } from './icons';
import { Switch, ToggleRow } from '@/components/ui/primitives';
import {
  DEFAULT_TEXTS, effectiveTheme, type FaqItem, type GalleryItem, type WebBrand, type WebEvent, type WebEventTexts, type WebHero, type WebTheme,
} from '@/lib/domain/webContent';
import { move, newId } from './model';
import { RowTools, TextField, UploadButton } from './parts';
import { Lineup } from './Lineup';
import { StyleEditor } from './StyleEditor';
import { TEXT_FIELDS, type NodeId } from './targets';
import { BrandIdentityFields } from './BrandIdentityFields';

export type Ask = (title: string, text: string) => Promise<boolean>;
type Update<T> = (fn: (d: T) => T, key?: string) => void;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Solo lo que la fecha cambia del estilo de la marca (lo demás sigue a la marca, también si la marca cambia después). */
export function themeOverrides(t: WebTheme, base: WebTheme): Partial<WebTheme> | null {
  const out: Partial<WebTheme> = {};
  for (const k of Object.keys(base) as (keyof WebTheme)[]) if (!same(t[k], base[k])) (out as Record<string, unknown>)[k] = t[k];
  return Object.keys(out).length ? out : null;
}

/** Ajustes de una parte, en el alcance de una fecha. */
export function EventNode({ node, ev, brand, update, ask, cover, openArtist, go }: {
  node: NodeId; ev: WebEvent; brand: WebBrand; update: Update<WebEvent>; ask: Ask; cover?: string | null;
  openArtist?: { id: string; n: number } | null; go: (target: string) => void;
}) {
  const set = (patch: Partial<WebEvent>, key?: string) => update((e) => ({ ...e, ...patch }), key);
  const texts = (n: NodeId) => TEXT_FIELDS.filter((f) => f.node === n).map((f) => <EventText key={f.key} k={f.key} ev={ev} update={update} />);
  switch (node) {
    case 'estilo':
      return <StyleEditor theme={effectiveTheme(brand, ev)} base={brand.theme} cover={cover}
        onChange={(fn, key) => update((e) => ({ ...e, theme: themeOverrides(fn(effectiveTheme(brand, e)), brand.theme) }), key)} />;
    case 'portada':
      return <Stack>{texts('portada')}<HeroComposition hero={ev.hero} update={update} classic={!ev.composition?.enabled} />
        {!ev.composition?.enabled && <HeroVideo ev={ev} set={set} />}
        <p className="ew-hint">La fecha y el lugar se editan en <a className="ew-inline-link" href="/panel/evento">Datos del evento</a>.</p>
      </Stack>;
    case 'entradas':
      return <Stack>{texts('entradas')}<p className="ew-hint">Las entradas, tandas y precios se cargan en <a className="ew-inline-link" href="/panel/entradas">Precios y entradas</a>. Acá van los textos de la sección.</p></Stack>;
    case 'vip':
      return <Stack><p className="ew-hint">Se ve solo si la fecha tiene mesas o vouchers VIP a la venta.</p>{texts('vip')}</Stack>;
    case 'noche':
      return <Stack>{texts('noche')}
        <p className="ew-hint">También usa el lugar cargado en Datos del evento y el aviso de edad de <button type="button" className="ew-inline-link" onClick={() => go('marca.ageNote')}>Datos de la marca</button>.</p>
      </Stack>;
    case 'lineup':
      return <Lineup lineup={ev.lineup} openId={openArtist} ask={ask} onChange={(fn, key) => update((e) => ({ ...e, lineup: fn(e.lineup) }), key)} />;
    case 'galeria':
      return <GalleryEditor ev={ev} update={update} ask={ask} />;
    case 'generos':
      return <GenresEditor ev={ev} set={set} />;
    default:
      return null;
  }
}

/** Ajustes de una parte, en el alcance "Toda la marca". */
export function BrandNode({ node, brand, update, ask }: { node: NodeId; brand: WebBrand; update: Update<WebBrand>; ask: Ask }) {
  const set = (patch: Partial<WebBrand>, key?: string) => update((b) => ({ ...b, ...patch }), key);
  if (node === 'estilo') return <StyleEditor theme={brand.theme} onChange={(fn, key) => update((b) => ({ ...b, theme: fn(b.theme) }), key)} />;
  if (node === 'preguntas') return <FaqEditor faq={brand.faq} update={(fn, key) => update((b) => ({ ...b, faq: fn(b.faq) }), key)} ask={ask} />;
  if (node !== 'datos') return null;
  return (
    <Stack>
      <div className="ew-field" data-target="marca.logo">
        <span className="ew-label">Logo</span>
        {brand.logo
          ? <div className="ew-logo"><img src={brand.logo} alt="Logo actual" /><button type="button" className="ew-media-remove" onClick={() => set({ logo: '' })}><Icon name="trash" size={16} />Quitar el logo</button></div>
          : <p className="ew-hint">Este archivo se muestra en el encabezado. Podés mostrar el nombre y el símbolo por separado.</p>}
        <UploadButton kind="image" maxSide={800} label={brand.logo ? 'Cambiar el logo' : 'Subir logo'} onUploaded={(logo) => set({ logo })} />
      </div>
      <TextField target="marca.instagram" label="Instagram" prefix="@" value={brand.instagram} max={60} placeholder="usuario" onChange={(instagram) => set({ instagram: instagram.replace(/^@/, '') }, 'marca.instagram')}
        hint="Solo el usuario. También podés pegar el link del perfil." />
      <TextField target="marca.contactEmail" label="Mail de contacto" value={brand.contactEmail} max={120} onChange={(contactEmail) => set({ contactEmail: contactEmail.trim() }, 'marca.contactEmail')}
        hint={brand.contactEmail && !EMAIL.test(brand.contactEmail) ? <span className="text-warn-ink">Ese mail no parece completo: hasta que lo esté, la web sigue mostrando el anterior.</span> : 'Aparece en Preguntas frecuentes y en el pie.'} />
      <TextField target="marca.ageNote" label="Aviso de edad" value={brand.ageNote} max={120} onChange={(ageNote) => set({ ageNote }, 'marca.ageNote')} hint="Va en el pie y en La noche." />
      <BrandIdentityFields identity={brand.identity} onChange={(field, value) => update((b) => ({
        ...b, identity: { ...b.identity, [field]: value },
      }), `marca.${field}`)} />
    </Stack>
  );
}

const Stack = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-5">{children}</div>;

/** Texto de una fecha: dice si es el de siempre ("Por defecto") y deja volver a él. */
function EventText({ k, ev, update }: { k: keyof WebEventTexts; ev: WebEvent; update: Update<WebEvent> }) {
  const f = TEXT_FIELDS.find((x) => x.key === k)!;
  const value = ev.texts[k];
  const isDefault = value === DEFAULT_TEXTS[k];
  const set = (v: string) => update((e) => ({ ...e, texts: { ...e.texts, [k]: v } }), `texts.${k}`);
  return (
    <TextField target={`texts.${k}`} label={f.label} value={value} max={f.max} multiline={k === 'tagline' || f.max > 160}
      placeholder={k === 'doors' ? 'Horario a confirmar' : undefined} hint={f.hint} onChange={set}
      aside={isDefault ? <span className="ew-tag ew-tag-off">Por defecto</span> : <button type="button" className="ew-link ew-link-sm" onClick={() => set(DEFAULT_TEXTS[k])}>Volver al de siempre</button>} />
  );
}

function HeroComposition({ hero, update, classic }: { hero: WebHero | undefined; update: Update<WebEvent>; classic: boolean }) {
  const set = (patch: Partial<WebHero>) => update((ev) => ({ ...ev, hero: { ...ev.hero, ...patch } }));
  return (
    <fieldset className="ew-field ew-hero-settings" data-target="hero">
      <legend className="ew-label">Composición de portada</legend>
      {hero?.logo && <div className="ew-logo"><img src={hero.logo} alt="Logo de la portada" /><button type="button" className="ew-media-remove" onClick={() => set({ logo: undefined })}><Icon name="trash" size={16} />Usar el original</button></div>}
      <UploadButton kind="image" maxSide={1600} label={hero?.logo ? 'Cambiar logo de portada' : 'Subir logo para esta fecha'} onUploaded={(logo) => set({ logo })} />
      <label className="ew-field"><span className="ew-label">Tamaño del logo</span>
        <select className="input" value={hero?.logoSize ?? 'normal'} onChange={(e) => set({ logoSize: e.target.value === 'normal' ? undefined : e.target.value as WebHero['logoSize'] })}>
          <option value="compact">Compacto</option><option value="normal">Normal</option><option value="large">Grande</option>
        </select>
      </label>
      {classic && <><label className="ew-field"><span className="ew-label">Botón de compra en celular</span>
        <select className="input" value={hero?.mobileOrder ?? 'logo-first'} onChange={(e) => set({ mobileOrder: e.target.value === 'action-first' ? 'action-first' : undefined })}>
          <option value="logo-first">Debajo del logo</option><option value="action-first">Arriba del logo</option>
        </select>
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={!hero?.hideCountdown} onChange={(e) => set({ hideCountdown: e.target.checked ? undefined : true })} />Mostrar cuenta regresiva</label></>}
    </fieldset>
  );
}

function HeroVideo({ ev, set }: { ev: WebEvent; set: (p: Partial<WebEvent>) => void }) {
  return (
    <div className="ew-field" data-target="video">
      <span className="ew-label">Video de portada</span>
      {ev.heroVideo
        ? <div className="ew-media"><video src={ev.heroVideo} muted loop playsInline autoPlay aria-label="Video de portada elegido" />
            <button type="button" className="ew-media-remove" onClick={() => set({ heroVideo: '' })}><Icon name="trash" size={16} />Quitar</button></div>
        : <p className="ew-hint">Un video corto arriba de todo, en lugar del humo de siempre. MP4 o WEBM de hasta 25 MB: conviene que dure unos 15 segundos y pese poco.</p>}
      <UploadButton kind="video" label={ev.heroVideo ? 'Cambiar el video' : 'Subir video'} onUploaded={(heroVideo) => set({ heroVideo })} />
    </div>
  );
}

function GenresEditor({ ev, set }: { ev: WebEvent; set: (p: Partial<WebEvent>, key?: string) => void }) {
  const [genre, setGenre] = useState('');
  function add() {
    const g = genre.trim();
    if (!g || ev.genres.length >= 12) return;
    set({ genres: [...ev.genres, g.slice(0, 40)] });
    setGenre('');
  }
  return (
    <Stack>
      <ToggleRow label="Cinta arriba de todo" detail="La tira que corre con los géneros de la noche." checked={ev.marquee} onChange={(marquee) => set({ marquee })} />
      <div className="ew-field" data-target="generos">
        <span className="ew-label">Géneros</span>
        {ev.genres.length > 0 && (
          <ul className="ew-genres" aria-label="Géneros">
            {ev.genres.map((g, i) => (
              <li key={`${g}-${i}`}>
                <span>{g}</span>
                <button type="button" aria-label={`Mover ${g} antes`} disabled={i === 0} onClick={() => set({ genres: move(ev.genres, i, i - 1) })}><Icon name="arrowUp" size={14} className="-rotate-90" /></button>
                <button type="button" aria-label={`Quitar ${g}`} onClick={() => set({ genres: ev.genres.filter((_, j) => j !== i) })}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        )}
        <form className="ew-inline-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label className="sr-only" htmlFor="ew-genre">Nuevo género</label>
          <input id="ew-genre" className="input" value={genre} maxLength={40} placeholder="Ej.: Dembow" disabled={ev.genres.length >= 12} onChange={(e) => setGenre(e.target.value)} />
          <button type="submit" className="ew-add ew-add-inline" disabled={!genre.trim() || ev.genres.length >= 12}><Icon name="plus" size={18} />Agregar</button>
        </form>
        <p className="ew-hint">{ev.genres.length >= 12 ? 'Llegaste al máximo de 12 géneros.' : 'También se listan en La noche, como "Música".'}</p>
      </div>
    </Stack>
  );
}

function GalleryEditor({ ev, update, ask }: { ev: WebEvent; update: Update<WebEvent>; ask: Ask }) {
  const setGallery = (fn: (g: GalleryItem[]) => GalleryItem[], key?: string) => update((e) => ({ ...e, gallery: fn(e.gallery) }), key);
  return (
    <div className="flex flex-col gap-3" data-target="galeria">
      {ev.gallery.map((g, i) => (
        <div key={g.id} className="ew-item ew-photo">
          <img src={g.url} alt={g.alt || `Foto ${i + 1}`} className="ew-photo-img" loading="lazy" />
          <div className="min-w-0 flex-1">
            <TextField label="Qué se ve (para quien no puede verla)" value={g.alt} max={160} placeholder="Ej.: La pista llena a las 3" onChange={(alt) => setGallery((l) => l.map((x) => (x.id === g.id ? { ...x, alt } : x)), `galeria.${g.id}`)} />
          </div>
          <RowTools name={`la foto ${i + 1}`} index={i} count={ev.gallery.length} onMove={(to) => setGallery((l) => move(l, i, to))}
            onRemove={async () => { if (await ask('¿Quitar esta foto?', 'Sale de la galería de esta fecha.')) setGallery((l) => l.filter((x) => x.id !== g.id)); }} />
        </div>
      ))}
      {!ev.gallery.length && <p className="ew-hint">Sin fotos, la sección no aparece.</p>}
      {ev.gallery.length < 30
        ? <UploadButton kind="image" maxSide={1800} multiple label={ev.gallery.length ? 'Sumar fotos' : 'Subir fotos'}
            onUploaded={(url) => setGallery((l) => [...l, { id: newId('g'), url, alt: '' }].slice(0, 30))} />
        : <p className="ew-hint">Llegaste al máximo de 30 fotos.</p>}
    </div>
  );
}

function FaqEditor({ faq, update, ask }: { faq: FaqItem[]; update: (fn: (f: FaqItem[]) => FaqItem[], key?: string) => void; ask: Ask }) {
  const patch = (id: string, p: Partial<FaqItem>) => update((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)), `faq.${id}.${Object.keys(p).join()}`);
  return (
    <div className="flex flex-col gap-3" data-target="preguntas">
      {faq.map((f, i) => (
        <div key={f.id} className="ew-item" data-off={f.hidden || undefined}>
          <div className="ew-item-head">
            <span className="ew-item-num num" aria-hidden>{i + 1}</span>
            <Switch checked={!f.hidden} label={`Mostrar la pregunta ${i + 1}`} on="Visible" off="Oculta" onChange={(v) => patch(f.id, { hidden: !v })} />
            <RowTools name={`la pregunta ${i + 1}`} index={i} count={faq.length} onMove={(to) => update((l) => move(l, i, to))}
              onRemove={async () => { if (await ask('¿Quitar esta pregunta?', f.q || 'La pregunta sin título.')) update((l) => l.filter((x) => x.id !== f.id)); }} />
          </div>
          <TextField label="Pregunta" value={f.q} max={200} onChange={(q) => patch(f.id, { q })} />
          <TextField label="Respuesta" multiline value={f.a} max={1500} onChange={(a) => patch(f.id, { a })} />
        </div>
      ))}
      {!faq.length && <p className="ew-hint">No hay preguntas. Con ninguna, la sección no aparece.</p>}
      <button type="button" className="ew-add" onClick={() => update((l) => [...l, { id: newId('faq'), q: '', a: '' }])}><Icon name="plus" size={18} />Agregar pregunta</button>
    </div>
  );
}
