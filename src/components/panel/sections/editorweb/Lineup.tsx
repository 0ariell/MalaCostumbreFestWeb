/** Lineup "full custom": cada artista con nombre, qué hace, horario, Instagram, foto, destacado y oculto. */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Switch } from '@/components/ui/primitives';
import type { Artist } from '@/lib/domain/webContent';
import { move, newId } from './model';
import { RowTools, TextField, UploadButton } from './parts';
import { FocalPicker } from './FocalPicker';

type Ask = (title: string, text: string) => Promise<boolean>;

/** `openId`: el artista que se tocó en la vista previa (se abre solo). `onChange(fn, key)`: `key` para deshacer por campo. */
export function Lineup({ lineup, onChange, ask, openId }: { lineup: Artist[]; onChange: (fn: (l: Artist[]) => Artist[], key?: string) => void; ask: Ask; openId?: { id: string; n: number } | null }) {
  const [editing, setEditing] = useState<string | null>(openId?.id ?? null);
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => { if (openId) setEditing(openId.id); }, [openId]);
  const patch = (id: string, p: Partial<Artist>) => onChange((l) => l.map((a) => (a.id === id ? { ...a, ...p } : a)), `lineup.${id}.${Object.keys(p).join()}`);
  function add() {
    const id = newId('a');
    onChange((l) => [...l, { id, name: '', role: '', time: '', instagram: '', photo: '', featured: false, hidden: false }]);
    setEditing(id);
    setFresh(id);
  }
  return (
    <div className="flex flex-col gap-2.5">
      {lineup.map((a, i) => (
        <ArtistRow key={a.id} artist={a} index={i} count={lineup.length} open={editing === a.id} autoFocus={fresh === a.id}
          onToggle={() => setEditing(editing === a.id ? null : a.id)}
          onPatch={(p) => patch(a.id, p)}
          onMove={(to) => onChange((l) => move(l, i, to))}
          onRemove={async () => { if (!a.name.trim() || (await ask(`¿Quitar a ${a.name}?`, 'Sale del lineup de esta fecha. Hasta que publiques, la web no cambia.'))) onChange((l) => l.filter((x) => x.id !== a.id)); }} />
      ))}
      {!lineup.length && <p className="ew-hint">Todavía no hay artistas. Sin artistas, la sección Lineup no aparece en la web.</p>}
      <button type="button" className="ew-add" onClick={add}><Icon name="plus" size={18} />Agregar artista</button>
    </div>
  );
}

function ArtistRow({ artist: a, index, count, open, autoFocus, onToggle, onPatch, onMove, onRemove }: {
  artist: Artist; index: number; count: number; open: boolean; autoFocus: boolean; onToggle: () => void;
  onPatch: (p: Partial<Artist>) => void; onMove: (to: number) => void; onRemove: () => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open && autoFocus) body.current?.querySelector('input')?.focus(); }, [open, autoFocus]);
  const label = a.name.trim() || 'Artista sin nombre';
  const detail = [a.role, a.time].filter(Boolean).join(' · ');
  return (
    <div className="ew-item ew-artist" data-off={a.hidden || undefined} data-open={open || undefined} data-target={`lineup.${a.id}`}>
      <div className="ew-artist-head">
        <button type="button" className="ew-artist-main" aria-expanded={open} onClick={onToggle}>
          <span className="ew-thumb" aria-hidden>{a.photo ? <img src={a.photo} alt="" style={{ objectPosition: a.focal ? `${a.focal.x}% ${a.focal.y}%` : undefined }} /> : <Icon name="user" size={18} />}</span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-semibold ${a.name.trim() ? '' : 'text-warn-ink'}`}>{label}</span>
            {(detail || a.featured || a.hidden) && (
              <span className="ew-artist-meta">
                {a.featured && <span className="ew-tag">Destacado</span>}
                {a.hidden && <span className="ew-tag ew-tag-off">Oculto</span>}
                {detail && <span className="truncate">{detail}</span>}
              </span>
            )}
          </span>
          <Icon name="chevron" size={18} className="ew-artist-chevron" />
        </button>
        <RowTools name={label} index={index} count={count} onMove={onMove} onRemove={onRemove} />
      </div>
      {open && (
        <div ref={body} className="ew-artist-body">
          <TextField label="Nombre" value={a.name} max={80} onChange={(name) => onPatch({ name })} hint={a.name.trim() ? undefined : <span className="text-warn-ink">Sin nombre no aparece en la web.</span>} />
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <TextField label="Qué hace" value={a.role} max={120} placeholder="Ej.: DJ set de reggaeton" onChange={(role) => onPatch({ role })} />
            <TextField label="Horario" value={a.time} max={40} placeholder="02:00 – 03:30" onChange={(time) => onPatch({ time })} />
          </div>
          <TextField label="Instagram" prefix="@" value={a.instagram} max={60} placeholder="usuario" onChange={(instagram) => onPatch({ instagram: instagram.replace(/^@/, '') })} />
          <div className="ew-field">
            <span className="ew-label">Foto</span>
            {a.photo && <FocalPicker src={a.photo} value={a.focal} crop="1 / 1" label={`Centro de la foto de ${label}`} onChange={(focal) => onPatch({ focal })} />}
            <div className="flex flex-wrap items-center gap-3">
              <UploadButton kind="image" maxSide={900} label={a.photo ? 'Cambiar foto' : 'Subir foto'} onUploaded={(photo) => onPatch({ photo, focal: undefined })} />
              {a.photo && <button type="button" className="ew-link" onClick={() => onPatch({ photo: '', focal: undefined })}>Quitar foto</button>}
            </div>
          </div>
          <div className="ew-switches">
            <div className="ew-switch-row"><span><b>Destacado</b><small>Más grande y con el color de acento.</small></span>
              <Switch checked={a.featured} label={`Destacar a ${label}`} on="Sí" off="No" onChange={(featured) => onPatch({ featured })} /></div>
            <div className="ew-switch-row"><span><b>En la web</b><small>Apagado, queda guardado pero no se muestra.</small></span>
              <Switch checked={!a.hidden} label={`Mostrar a ${label} en la web`} on="Visible" off="Oculto" onChange={(v) => onPatch({ hidden: !v })} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
