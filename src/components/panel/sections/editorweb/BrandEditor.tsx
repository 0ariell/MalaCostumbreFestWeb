/** Alcance "Toda la marca": estilo, logo, contacto y preguntas frecuentes (valen para todas las fechas). */
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Switch } from '@/components/ui/primitives';
import { TITLE_FONTS, type FaqItem, type WebBrand } from '@/lib/domain/webContent';
import { move, newId } from './model';
import { Group, RowTools, TextField, UploadButton } from './parts';
import { StyleEditor } from './StyleEditor';

type Ask = (title: string, text: string) => Promise<boolean>;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

export function BrandEditor({ brand, update, ask }: { brand: WebBrand; update: (fn: (b: WebBrand) => WebBrand) => void; ask: Ask }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(['estilo']));
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const set = (patch: Partial<WebBrand>) => update((b) => ({ ...b, ...patch }));
  const setFaq = (fn: (faq: FaqItem[]) => FaqItem[]) => update((b) => ({ ...b, faq: fn(b.faq) }));
  const font = TITLE_FONTS.find((f) => f.id === brand.theme.titleFont)?.label.replace(/ \(.*\)$/, '');
  const visibleFaq = brand.faq.filter((f) => !f.hidden).length;

  return (
    <div className="ew-groups">
      <Group title="Estilo" icon="star" open={open.has('estilo')} onToggle={() => toggle('estilo')}
        summary={<><span className="ew-dots" aria-hidden>{[brand.theme.bg, brand.theme.primary, brand.theme.accent].map((c) => <i key={c} style={{ background: c }} />)}</span>{font}</>}>
        <StyleEditor theme={brand.theme} onChange={(fn) => update((b) => ({ ...b, theme: fn(b.theme) }))} />
      </Group>

      <Group title="Logo" icon="image" open={open.has('logo')} onToggle={() => toggle('logo')} summary={brand.logo ? 'Logo propio' : 'La estrella de siempre'}>
        <div className="flex flex-col gap-4">
          {brand.logo
            ? <div className="ew-logo"><img src={brand.logo} alt="Logo actual" /><button type="button" className="ew-media-remove" onClick={() => set({ logo: '' })}><Icon name="trash" size={16} />Quitar el logo</button></div>
            : <p className="ew-hint">Sin logo propio, la web muestra la estrella y "Mala Costumbre". Un PNG con fondo transparente queda mejor.</p>}
          <UploadButton kind="image" maxSide={800} label={brand.logo ? 'Cambiar el logo' : 'Subir logo'} onUploaded={(logo) => set({ logo })} />
        </div>
      </Group>

      <Group title="Contacto y avisos" icon="mail" open={open.has('contacto')} onToggle={() => toggle('contacto')} summary={brand.instagram ? `@${brand.instagram}` : brand.contactEmail}>
        <div className="flex flex-col gap-4">
          <TextField label="Instagram" prefix="@" value={brand.instagram} max={60} placeholder="usuario" onChange={(instagram) => set({ instagram: instagram.replace(/^@/, '') })}
            hint="Solo el usuario. También podés pegar el link del perfil." />
          <TextField label="Mail de contacto" value={brand.contactEmail} max={120} onChange={(contactEmail) => set({ contactEmail: contactEmail.trim() })}
            hint={brand.contactEmail && !EMAIL.test(brand.contactEmail) ? <span className="text-warn-ink">Ese mail no parece completo: hasta que lo esté, la web sigue mostrando el anterior.</span> : 'Aparece en Preguntas frecuentes y en el pie.'} />
          <TextField label="Aviso de edad" value={brand.ageNote} max={120} onChange={(ageNote) => set({ ageNote })} hint="Va en el pie y en La noche." />
        </div>
      </Group>

      <Group title="Preguntas frecuentes" icon="list" open={open.has('faq')} onToggle={() => toggle('faq')} summary={`${visibleFaq} ${visibleFaq === 1 ? 'pregunta' : 'preguntas'} en la web`}>
        <div className="flex flex-col gap-3">
          {brand.faq.map((f, i) => (
            <div key={f.id} className="ew-item" data-off={f.hidden || undefined}>
              <div className="ew-item-head">
                <span className="ew-item-num num" aria-hidden>{i + 1}</span>
                <Switch checked={!f.hidden} label={`Mostrar la pregunta ${i + 1}`} on="Visible" off="Oculta" onChange={(v) => setFaq((l) => l.map((x) => (x.id === f.id ? { ...x, hidden: !v } : x)))} />
                <RowTools name={`la pregunta ${i + 1}`} index={i} count={brand.faq.length} onMove={(to) => setFaq((l) => move(l, i, to))}
                  onRemove={async () => { if (await ask('¿Quitar esta pregunta?', f.q || 'La pregunta sin título.')) setFaq((l) => l.filter((x) => x.id !== f.id)); }} />
              </div>
              <TextField label="Pregunta" value={f.q} max={200} onChange={(q) => setFaq((l) => l.map((x) => (x.id === f.id ? { ...x, q } : x)))} />
              <TextField label="Respuesta" multiline value={f.a} max={1500} onChange={(a) => setFaq((l) => l.map((x) => (x.id === f.id ? { ...x, a } : x)))} />
            </div>
          ))}
          {!brand.faq.length && <p className="ew-hint">No hay preguntas. Con ninguna, la sección no aparece.</p>}
          <button type="button" className="ew-add" onClick={() => setFaq((l) => [...l, { id: newId('faq'), q: '', a: '' }])}><Icon name="plus" size={18} />Agregar pregunta</button>
        </div>
      </Group>
    </div>
  );
}
