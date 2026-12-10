import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { EIcon as Icon } from './icons';
import { Modal } from '@/components/ui/primitives';
import { type WebVersion } from '@/lib/data/supabase/webContent';
import { dateTime } from '@/lib/domain/money';
import { useBackToClose } from '@/lib/hooks/navigation';
import { NODES, searchSettings, type NodeId } from './targets';
import { useWebDoc, type SaveState } from './useWebDoc';
import { LoadingGlyph } from '@/components/ui/LoadingState';

/** Pantalla de ajustes de una parte: "← Volver", el nombre y, si se puede, el ojo para mostrarla u ocultarla. */
export function NodeDetail({ node, inSheet, onBack, onExpand, visible, onVisible, fixed, children }: {
  node: NodeId; inSheet: boolean; onBack: () => void; onExpand?: () => void; visible?: boolean; onVisible: (on: boolean) => void; fixed: boolean; children: ReactNode;
}) {
  return (
    <section className="ew-detail" aria-labelledby={`ew-detail-${node}`}>
      <div className="ew-detail-head">
        <button type="button" className="ew-back" onClick={onBack} aria-label={inSheet ? 'Cerrar los ajustes' : 'Volver al esquema de la página'}>
          <Icon name={inSheet ? 'close' : 'back'} size={18} />{!inSheet && 'Volver'}
        </button>
        <h2 id={`ew-detail-${node}`} className="ew-detail-title" tabIndex={-1}><Icon name={NODES[node].icon} size={19} className="text-chrome" />{NODES[node].label}</h2>
        {visible !== undefined && !fixed && (
          <button type="button" className="ew-eye ew-eye-text" aria-pressed={visible} onClick={() => onVisible(!visible)}>
            <Icon name={visible ? 'eye' : 'eyeOff'} size={18} />{visible ? 'Se ve' : 'Oculta'}
          </button>
        )}
        {onExpand && <button type="button" className="ew-link ew-link-sm" onClick={onExpand}>Ver todo</button>}
      </div>
      {visible === false && !fixed && <p className="ew-note"><Icon name="eyeOff" size={16} />Esta sección está oculta: lo que cambies se guarda, pero no se ve en la web hasta que la muestres.</p>}
      <div className="ew-detail-body">{children}</div>
    </section>
  );
}
/** "Buscar ajuste": escribí "instagram", "frase", "colores"… y te lleva al campo. */
export function SettingSearch({ onPick }: { onPick: (target: string) => void }) {
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const results = searchSettings(q);
  const pick = (t: string) => { setQ(''); onPick(t); };
  const onKey = (event: ReactKeyboardEvent, index: number) => {
    if (event.key === 'Escape') { event.preventDefault(); setQ(''); input.current?.focus(); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const options = list.current?.querySelectorAll<HTMLButtonElement>('button');
    if (!options?.length) return;
    event.preventDefault();
    if (index < 0) { options[event.key === 'ArrowDown' ? 0 : options.length - 1]?.focus(); return; }
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    if (next < 0 || next >= options.length) input.current?.focus();
    else options[next]?.focus();
  };
  return (
    <div className="ew-search" role="search">
      <label htmlFor="ew-search" className="sr-only">Buscar ajuste</label>
      <span className="ew-search-box">
        <Icon name="search" size={18} />
        <input ref={input} id="ew-search" className="input" type="search" placeholder="Buscar ajuste (frase, colores, instagram…)" value={q} autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { e.preventDefault(); pick(results[0].target); } else onKey(e, -1); }} />
      </span>
      {q.trim() && (
        <ul ref={list} className="ew-search-results" aria-label="Ajustes encontrados">
          {results.length
            ? results.map((r, index) => (
                <li key={r.target}><button type="button" onKeyDown={(e) => onKey(e, index)} onClick={() => pick(r.target)}><span className="font-semibold text-ink">{r.label}</span><span className="text-[13px] text-muted">{r.where}</span></button></li>
              ))
            : <li className="ew-hint px-3 py-2">No hay ajustes con "{q.trim()}". Probá con otra palabra.</li>}
        </ul>
      )}
    </div>
  );
}
/** Avisos de arriba: algo recuperado sin guardar, o alguien publicó mientras editabas. */
export function Notices({ w, onUseRemote, onKeepMine }: { w: ReturnType<typeof useWebDoc>; onUseRemote: () => void; onKeepMine: () => void }) {
  return <>
    {w.recovered && (
      <div className="ew-notice" role="status">
        <Icon name="check" size={18} />
        <p className="flex-1">Recuperamos cambios que no se habían guardado en esta pestaña.</p>
        <button type="button" className="ew-link" onClick={w.dismissRecovered}>Entendido</button>
      </div>
    )}
    {w.conflict && (
      <div className="ew-notice" data-tone="warn" role="alert">
        <Icon name="alert" size={18} />
        <p className="flex-1">{w.conflict.kind === 'published'
          ? <>La versión publicada cambió{w.conflict.at ? ` (${dateTime(w.conflict.at)})` : ''}. Pausamos el guardado hasta que elijas qué conservar.</>
          : <>El borrador cambió en otra sesión. Pausamos el guardado hasta que elijas qué conservar.</>}</p>
        <span className="flex flex-wrap gap-3">
          <button type="button" className="ew-link" onClick={onUseRemote}>Cargar lo guardado</button>
          <button type="button" className="ew-link" onClick={onKeepMine}>Guardar mi borrador</button>
        </span>
      </div>
    )}
  </>;
}
export function SaveStatus({ save, count, error, retry }: { save: SaveState; count: number; error: string | null; retry: () => void }) {
  if (save === 'oversize') return <span className="ew-status" data-tone="bad" role="status"><i aria-hidden />La página supera el tamaño máximo. Quitá contenido para guardar.</span>;
  if (save === 'error') {
    return <span className="ew-status" data-tone="bad" role="status">
      <i aria-hidden />Sin guardar: se reintenta solo<button type="button" className="ew-link" onClick={retry} title={error ?? undefined}>Reintentar</button>
    </span>;
  }
  const [tone, text] = save === 'pending' || save === 'saving' ? ['busy', 'Guardando…'] as const
    : count ? ['warn', `Cambios sin publicar: ${count}`] as const
    : ['ok', 'Igual que la web'] as const;
  return <span className="ew-status" data-tone={tone} role="status" aria-live="polite">{tone === 'busy' ? <LoadingGlyph className="loading-glyph-button" /> : <i aria-hidden />}{text}</span>;
}
export function HistoryModal({ open, onClose, versions, onRestore }: { open: boolean; onClose: () => void; versions: WebVersion[]; onRestore: (v: WebVersion) => void }) {
  useBackToClose(open, onClose);
  return (
    <Modal open={open} onClose={onClose} title="Historial">
      <p className="text-[15px] text-muted">Cada vez que se publica queda una versión. "Volver a esta" la deja como borrador para revisarla antes de publicar.</p>
      {versions.length
        ? <ol className="ew-history">
            {versions.map((v, i) => (
              <li key={v.id}>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold num">{dateTime(v.at)}{i === 0 && <span className="ew-tag ml-2">En la web</span>}</span>
                  <span className="block text-[13px] text-muted">Publicó {v.by}</span>
                </span>
                {i > 0 && <Button size="sm" onClick={() => onRestore(v)}>Volver a esta</Button>}
              </li>
            ))}
          </ol>
        : <p className="ew-hint">Todavía no se publicó nada. La primera vez que publiques, va a aparecer acá.</p>}
    </Modal>
  );
}
