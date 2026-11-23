/** Alcance de una fecha: textos, lineup, géneros y cinta, secciones, galería, video de portada y colores propios. */
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Switch, ToggleRow } from '@/components/ui/primitives';
import { FIXED_SECTIONS, SECTION_LABELS, effectiveTheme, type GalleryItem, type WebBrand, type WebEvent, type WebEventTexts, type WebTheme } from '@/lib/domain/webContent';
import { move, newId } from './model';
import { Group, RowTools, TextField, UploadButton } from './parts';
import { Lineup } from './Lineup';
import { StyleEditor } from './StyleEditor';

type Ask = (title: string, text: string) => Promise<boolean>;

const VIP_TEXTS: { key: keyof WebEventTexts; label: string; max: number }[] = [
  { key: 'vipTitle', label: 'Título de la sección', max: 160 },
  { key: 'vipSubtitle', label: 'Bajada', max: 160 },
  { key: 'vipTablesSoldOut', label: 'Cuando no quedan mesas pero sí vouchers', max: 160 },
  { key: 'vipAllSoldOutTitle', label: 'Todo vendido: título', max: 160 },
  { key: 'vipAllSoldOutBody', label: 'Todo vendido: texto', max: 300 },
  { key: 'vipOnlyVouchersLeft', label: 'Aviso de vouchers disponibles', max: 160 },
];

export function EventEditor({ ev, brand, update, ask }: { ev: WebEvent; brand: WebBrand; update: (fn: (e: WebEvent) => WebEvent) => void; ask: Ask }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(['textos']));
  const [genre, setGenre] = useState('');
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const set = (patch: Partial<WebEvent>) => update((e) => ({ ...e, ...patch }));
  const setText = (k: keyof WebEventTexts, v: string) => update((e) => ({ ...e, texts: { ...e.texts, [k]: v } }));
  const fixed = ev.sections.filter((s) => FIXED_SECTIONS.includes(s.id));
  const movable = ev.sections.filter((s) => !FIXED_SECTIONS.includes(s.id));
  const setGallery = (fn: (g: GalleryItem[]) => GalleryItem[]) => update((e) => ({ ...e, gallery: fn(e.gallery) }));
  const theme: WebTheme = effectiveTheme(brand, ev);
  const visibleArtists = ev.lineup.filter((a) => a.name.trim() && !a.hidden).length;
  function addGenre() {
    const g = genre.trim();
    if (!g || ev.genres.length >= 12) return;
    set({ genres: [...ev.genres, g.slice(0, 40)] });
    setGenre('');
  }

  return (
    <div className="ew-groups">
      <Group title="Textos" icon="edit" open={open.has('textos')} onToggle={() => toggle('textos')} summary={ev.texts.tagline}>
        <div className="flex flex-col gap-4">
          <TextField label="Frase de la portada" value={ev.texts.tagline} max={160} multiline onChange={(v) => setText('tagline', v)} />
          <TextField label="Horario de puertas" value={ev.texts.doors} max={160} placeholder="Horario a confirmar" onChange={(v) => setText('doors', v)} />
          <TextField label="Cartel cuando se agota la primera tanda" value={ev.texts.firstBatchGone} max={160} onChange={(v) => setText('firstBatchGone', v)} />
          <details className="ew-more">
            <summary><Icon name="chevron" size={16} />Textos de Mesas y VIP</summary>
            <div className="flex flex-col gap-4 pt-3">
              {VIP_TEXTS.map((t) => <TextField key={t.key} label={t.label} value={ev.texts[t.key]} max={t.max} multiline={t.max > 160} onChange={(v) => setText(t.key, v)} />)}
            </div>
          </details>
        </div>
      </Group>

      <Group title="Lineup" icon="users" open={open.has('lineup')} onToggle={() => toggle('lineup')} summary={visibleArtists ? `${visibleArtists} ${visibleArtists === 1 ? 'artista' : 'artistas'} en la web` : 'Sin artistas'}>
        <Lineup lineup={ev.lineup} onChange={(fn) => update((e) => ({ ...e, lineup: fn(e.lineup) }))} ask={ask} />
      </Group>

      <Group title="Géneros y cinta" icon="trending" open={open.has('generos')} onToggle={() => toggle('generos')} summary={ev.genres.join(' · ') || 'Sin géneros'}>
        <div className="flex flex-col gap-4">
          <ToggleRow label="Cinta de géneros arriba de todo" detail="La tira que corre con los géneros de la noche." checked={ev.marquee} onChange={(marquee) => set({ marquee })} />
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
          <form className="ew-inline-add" onSubmit={(e) => { e.preventDefault(); addGenre(); }}>
            <label className="sr-only" htmlFor="ew-genre">Nuevo género</label>
            <input id="ew-genre" className="input" value={genre} maxLength={40} placeholder="Ej.: Dembow" disabled={ev.genres.length >= 12} onChange={(e) => setGenre(e.target.value)} />
            <button type="submit" className="ew-add ew-add-inline" disabled={!genre.trim() || ev.genres.length >= 12}><Icon name="plus" size={18} />Agregar</button>
          </form>
          {ev.genres.length >= 12 && <p className="ew-hint">Llegaste al máximo de 12 géneros.</p>}
        </div>
      </Group>

      <Group title="Secciones" icon="list" open={open.has('secciones')} onToggle={() => toggle('secciones')}
        summary={`${ev.sections.filter((s) => s.on).length} de ${ev.sections.length} en la web`}>
        <div className="flex flex-col gap-2">
          <p className="ew-hint mb-1">Prendé, apagá y ordená lo que se ve debajo de la portada. Portada y Entradas van siempre primero: sin ellas no se puede comprar.</p>
          <ul className="ew-sections">
            {fixed.map((s) => (
              <li key={s.id} data-fixed>
                <span className="flex-1 font-semibold">{SECTION_LABELS[s.id]}</span>
                <span className="ew-tag ew-tag-off">Fija</span>
              </li>
            ))}
            {movable.map((s, i) => (
              <li key={s.id} data-off={!s.on || undefined}>
                <span className="min-w-0 flex-1 truncate font-semibold">{SECTION_LABELS[s.id]}</span>
                <Switch checked={s.on} label={`Mostrar ${SECTION_LABELS[s.id]}`} on="Visible" off="Oculta"
                  onChange={(on) => set({ sections: ev.sections.map((x) => (x.id === s.id ? { ...x, on } : x)) })} />
                <RowTools name={SECTION_LABELS[s.id]} index={i} count={movable.length} onMove={(to) => set({ sections: [...fixed, ...move(movable, i, to)] })} />
              </li>
            ))}
          </ul>
        </div>
      </Group>

      <Group title="Galería de fotos" icon="image" open={open.has('galeria')} onToggle={() => toggle('galeria')}
        summary={ev.gallery.length ? `${ev.gallery.length} ${ev.gallery.length === 1 ? 'foto' : 'fotos'}` : 'Sin fotos'}>
        <div className="flex flex-col gap-3">
          {!ev.sections.find((s) => s.id === 'galeria')?.on && ev.gallery.length > 0 && (
            <p className="ew-note"><Icon name="alert" size={16} />La sección Galería está apagada: prendela en Secciones para que se vea.</p>
          )}
          {ev.gallery.map((g, i) => (
            <div key={g.id} className="ew-item ew-photo">
              <img src={g.url} alt={g.alt || `Foto ${i + 1}`} className="ew-photo-img" loading="lazy" />
              <div className="min-w-0 flex-1">
                <TextField label="Qué se ve (para quien no puede verla)" value={g.alt} max={160} placeholder="Ej.: La pista llena a las 3" onChange={(alt) => setGallery((l) => l.map((x) => (x.id === g.id ? { ...x, alt } : x)))} />
              </div>
              <RowTools name={`la foto ${i + 1}`} index={i} count={ev.gallery.length} onMove={(to) => setGallery((l) => move(l, i, to))}
                onRemove={async () => { if (await ask('¿Quitar esta foto?', 'Sale de la galería de esta fecha.')) setGallery((l) => l.filter((x) => x.id !== g.id)); }} />
            </div>
          ))}
          {ev.gallery.length < 30
            ? <UploadButton kind="image" maxSide={1800} multiple label={ev.gallery.length ? 'Sumar fotos' : 'Subir fotos'}
                onUploaded={(url) => setGallery((l) => [...l, { id: newId('g'), url, alt: '' }].slice(0, 30))} />
            : <p className="ew-hint">Llegaste al máximo de 30 fotos.</p>}
        </div>
      </Group>

      <Group title="Video de portada" icon="monitor" open={open.has('video')} onToggle={() => toggle('video')} summary={ev.heroVideo ? 'Con video' : 'Sin video: la portada fija'}>
        <div className="flex flex-col gap-4">
          {ev.heroVideo
            ? <div className="ew-media"><video src={ev.heroVideo} muted loop playsInline autoPlay aria-label="Video de portada elegido" />
                <button type="button" className="ew-media-remove" onClick={() => set({ heroVideo: '' })}><Icon name="trash" size={16} />Quitar</button></div>
            : <p className="ew-hint">Un video corto arriba de todo, en lugar de la portada fija. MP4 o WEBM de hasta 25 MB: conviene que dure unos 15 segundos y pese poco, para que cargue rápido con datos.</p>}
          <UploadButton kind="video" label={ev.heroVideo ? 'Cambiar el video' : 'Subir video'} onUploaded={(heroVideo) => set({ heroVideo })} />
        </div>
      </Group>

      <Group title="Colores propios" icon="star" open={open.has('colores')} onToggle={() => toggle('colores')} summary={ev.theme ? 'Esta fecha tiene sus colores' : 'Usa los de la marca'}>
        <div className="flex flex-col gap-5">
          <ToggleRow label="Colores propios para esta fecha" detail={ev.theme ? 'Esta fecha se ve distinta del resto. Apagalo para volver a los de la marca.' : 'Apagado, la fecha usa el estilo de "Toda la marca".'}
            checked={!!ev.theme} onChange={(on) => set({ theme: on ? { ...theme, background: { ...theme.background } } : null })} />
          {ev.theme && <StyleEditor theme={theme} onChange={(fn) => update((e) => ({ ...e, theme: e.theme ? fn(effectiveTheme(brand, e)) : null }))} />}
        </div>
      </Group>
    </div>
  );
}
