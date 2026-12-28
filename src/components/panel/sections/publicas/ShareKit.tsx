import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/toast';
import { readyTexts, storyImage, type StoryInput } from './storyImage';

/** Para que una pública comparta sin armar nada: la imagen de historia con su QR y tres mensajes con su link. */
export function ShareKit({ story, day }: { story: StoryInput; day: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [state, setState] = useState<'cerrado' | 'armando' | 'listo' | 'error'>('cerrado');
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function build() {
    setState('armando');
    try { const f = await storyImage(story); setFile(f); setPreview(URL.createObjectURL(f)); setState('listo'); }
    catch { setState('error'); }
  }
  // La imagen se arma recién al abrir (y queda lista: compartir tiene que salir directo del toque).
  function toggle(open: boolean) { if (open && (state === 'cerrado' || state === 'error')) void build(); }

  function download() {
    const a = document.createElement('a');
    a.href = preview; a.download = file!.name; a.click();
  }
  const canShareFile = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] });
  async function shareImage() {
    if (!file) return;
    if (!canShareFile) return download();
    try { await navigator.share({ files: [file] }); } catch { /* canceló */ }
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast('Mensaje copiado'); } catch { toast('No se pudo copiar. Mantené apretado el texto para copiarlo.', 'bad'); }
  }

  return (
    <details className="group w-full border-t border-line pt-1" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        Imagen y mensajes listos para compartir<Icon name="chevron" size={18} className="shrink-0 rotate-90 text-muted group-open:-rotate-90" />
      </summary>
      <div className="grid gap-6 pt-3 sm:grid-cols-[200px_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <div className="grid aspect-[9/16] w-full max-w-[200px] place-items-center self-center overflow-hidden rounded-[var(--radius-ctl)] bg-surface-2 text-center text-sm text-muted" aria-busy={state === 'armando' || undefined}>
            {state === 'listo' ? <img src={preview} alt={`Imagen para historias: ${story.name}, con tu QR y el código ${story.code}`} className="size-full object-cover" />
              : state === 'error' ? <span role="alert" className="flex flex-col items-center gap-3 p-4">No se pudo armar la imagen.<Button size="sm" onClick={() => void build()}>Reintentar</Button></span>
              : <span role="status">Armando tu imagen…</span>}
          </div>
          <Button disabled={state !== 'listo'} onClick={() => void shareImage()}><Icon name={canShareFile ? 'share' : 'download'} size={18} />{canShareFile ? 'Compartir imagen' : 'Descargar imagen'}</Button>
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted">En Instagram, además de la imagen, pegá tu link con el sticker “Enlace”: ahí es donde la gente toca.</p>
          <ul className="mt-2">
            {readyTexts({ ...story, day }).map((t) => (
              <li key={t.id} className="border-b border-line py-3.5 last:border-b-0">
                <p className="text-[15px] font-semibold">{t.label}</p>
                <p className="mt-1 text-sm break-words text-muted">{t.text}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <a className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-ctl)] bg-surface-2 px-4 text-[15px] font-semibold hover:bg-surface-3" href={`https://wa.me/?text=${encodeURIComponent(t.text)}`} target="_blank" rel="noreferrer"><Icon name="share" size={18} />WhatsApp</a>
                  <Button onClick={() => void copy(t.text)}><Icon name="copy" size={18} />Copiar</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}
