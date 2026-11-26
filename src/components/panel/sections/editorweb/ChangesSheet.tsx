/**
 * "Qué cambia": antes de publicar, la lista legible de lo que cambia respecto de la web de ahora.
 * Tocar un ítem lleva a ese campo (y cierra la hoja). Publicar es la única acción principal.
 */
import { Button } from '@/components/ui/Button';
import { EIcon as Icon } from './icons';
import { Modal } from '@/components/ui/primitives';
import { useBackToClose } from '@/lib/hooks/navigation';
import type { Change } from './diff';
import { joinList } from './model';
import { NODES, nodeOf } from './targets';

export function ChangesSheet({ open, onClose, changes, parts, scopeName, busy, warnings, onGo, onPublish }: {
  open: boolean; onClose: () => void; changes: Change[]; parts: string[]; scopeName: string; busy: boolean;
  warnings: { target: string; text: string }[];
  onGo: (target: string) => void; onPublish: () => void;
}) {
  useBackToClose(open, onClose);
  return (
    <Modal open={open} onClose={onClose} title="¿Publicar los cambios?">
      <p className="text-[15px] text-muted">Se ven en la web de {scopeName} apenas publiques.{parts.length > 0 && <> Cambian {joinList(parts)}.</>}</p>
      {changes.length
        ? <ul className="ew-changes" aria-label="Qué cambia">
            {changes.map((c, i) => {
              const node = nodeOf(c.target);
              return (
                <li key={`${c.target}-${i}`}>
                  <button type="button" className="ew-change" onClick={() => onGo(c.target)} aria-label={`${c.label}: ${c.detail}. Ir a ese ajuste`}>
                    <span className="ew-row-icon" aria-hidden><Icon name={node ? NODES[node].icon : 'list'} size={17} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-ink">{c.label}</span>
                      <span className="block text-[13px] leading-snug break-words text-muted">{c.detail}</span>
                    </span>
                    <Icon name="chevron" size={16} className="text-faint" />
                  </button>
                </li>
              );
            })}
          </ul>
        : <p className="ew-hint">Es igual a lo que ya está publicado.</p>}
      {warnings.length > 0 && <section className="ew-publish-warnings" aria-label="Recomendaciones antes de publicar">
        <h3><Icon name="alert" size={17} /> Recomendaciones antes de publicar</h3>
        <ul>{warnings.map((item) => <li key={`${item.target}:${item.text}`}><button type="button" className="ew-link" onClick={() => onGo(item.target)}>{item.text}</button></li>)}</ul>
      </section>}
      <p className="ew-hint">Podés recuperar una versión anterior desde Historial.</p>
      <div className="ew-sheet-actions">
        <Button variant="secondary" onClick={onClose}>Seguir editando</Button>
        <Button variant="primary" onClick={onPublish} loading={busy}>Publicar</Button>
      </div>
    </Modal>
  );
}
