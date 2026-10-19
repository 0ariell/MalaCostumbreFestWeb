import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/primitives';
import { useBackToClose } from '@/lib/hooks/navigation';
import { href, type NavItem } from './nav';

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Busca exclusivamente en las secciones autorizadas de la sesión actual. */
export function PanelSearch({ open, onClose, items, currentSection }: { open: boolean; onClose: () => void; items: NavItem[]; currentSection: string }) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useBackToClose(open, onClose);
  const results = useMemo(() => {
    const terms = normalize(query).trim().split(/\s+/);
    return items.filter((item) => terms.every((term) => normalize(`${item.label} ${item.short ?? ''} ${item.group}`).includes(term)));
  }, [items, query]);
  useEffect(() => { if (open) input.current?.focus(); else setQuery(''); }, [open]);

  return <Modal open={open} onClose={onClose} title="Buscar sección">
    <div className="panel-search-field">
      <Icon name="search" size={20} />
      <input ref={input} className="input" aria-label="Nombre de la sección" placeholder="Ventas, entradas, equipo…" value={query} onChange={(e) => setQuery(e.target.value)} />
    </div>
    <p className="sr-only" role="status">{results.length} secciones encontradas</p>
    <nav aria-label="Resultados de búsqueda" className="panel-search-results">
      {results.map((item) => <a key={item.section} href={href(item.section)} onClick={item.section === currentSection ? onClose : undefined} className="panel-search-result">
        <Icon name={item.icon} size={20} />
        <span><strong>{item.label}</strong><small>{item.group}</small></span>
        <Icon name="chevron" size={16} />
      </a>)}
      {!results.length && <div className="panel-search-empty"><Icon name="search" size={28} /><p>No encontramos esa sección.</p><span>Probá con otro nombre o una palabra más corta.</span></div>}
    </nav>
    <p className="panel-search-hint">Tab para recorrer · Enter para abrir · Esc para cerrar</p>
  </Modal>;
}
