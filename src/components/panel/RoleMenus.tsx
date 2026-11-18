import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { RoleMenu } from './nav';
import { useSlidingSelection } from './useSlidingSelection';

export function RoleMenus({ groups, section, mobile = false }: { groups: RoleMenu[]; section: string; mobile?: boolean }) {
  const activeGroup = groups.find((g) => g.links.some((link) => link.section === section))?.id;
  // Al abrir el menú, todos los grupos (Dueño, Pública, Organizador…) arrancan cerrados: se abre el que se toca.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const selectionRef = useSlidingSelection<HTMLDivElement>(`${section}:${[...expanded].join(',')}`);
  const linkCls = `panel-nav-link flex items-center gap-2.5 rounded-[var(--radius-ctl)] px-3 text-[14px] text-muted transition-colors hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-surface-3 aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:[&_svg]:text-chrome ${mobile ? 'min-h-12' : 'min-h-10'}`;
  /** Los links, con un subtítulo cada vez que cambia de grupo (Día a día, Configuración…). */
  const links = (list: RoleMenu['links']) => list.map((link, i) => (
    <div key={link.href}>
      {link.group && link.group !== list[i - 1]?.group && <p className={`panel-nav-group px-3 pb-1 text-[11.5px] font-semibold tracking-[.08em] text-faint uppercase ${i === 0 ? 'pt-1' : 'pt-5'}`}>{link.group}</p>}
      <a href={link.href} aria-current={link.section === section ? 'page' : undefined} className={linkCls}><Icon name={link.icon} size={18} /><span>{link.label}</span>{link.section === section && <span className="panel-nav-marker" aria-hidden />}</a>
    </div>
  ));
  const homeCls = `panel-nav-home ${linkCls}`;
  // Varias fechas: siempre a mano para pasar de una fiesta a otra.
  const home = <><a href="/panel" aria-current={section === '' ? 'page' : undefined} className={homeCls}><Icon name="home" size={18} />Inicio</a>
    <a href="/panel/fechas" className={linkCls}><Icon name="calendar" size={18} /><span>Cambiar de fecha</span></a></>;
  // Un solo menú (el del dueño): va plano, sin cajas ni acordeón; los grupos son subtítulos.
  if (groups.length === 1) return <div ref={selectionRef} className="panel-role-menu flex flex-col gap-1"><span className="panel-selection" aria-hidden />{home}<div className="mt-4">{links(groups[0].links)}</div></div>;
  return <div ref={selectionRef} className="panel-role-menu flex flex-col gap-2">
    <span className="panel-selection" aria-hidden />
    {home}
    {groups.map((group) => {
      const open = expanded.has(group.id);
      const id = `role-menu-${mobile ? 'mobile' : 'desktop'}-${group.id}`;
      return <div key={group.id}>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setExpanded((current) => {
          const next = new Set(current);
          if (next.has(group.id)) next.delete(group.id); else next.add(group.id);
          return next;
        })} className={`flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-ctl)] px-3 text-left text-[15px] font-semibold hover:bg-surface-2 ${activeGroup === group.id ? 'text-chrome' : 'text-ink'}`}>
          <Icon name={group.icon} size={18} />
          <span className="flex-1">{group.label}</span>
          <Icon name="chevron" size={18} className={`text-faint transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        <div id={id} aria-hidden={!open} inert={!open || undefined} className={`disclosure-motion ${open ? 'is-open' : ''}`}>
          <div className="min-h-0 overflow-hidden"><div className="ml-4 border-l border-line py-1 pl-1">{links(group.links)}</div></div>
        </div>
      </div>;
    })}
  </div>;
}
