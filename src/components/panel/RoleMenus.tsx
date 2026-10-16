import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { RoleMenu } from './nav';

export function RoleMenus({ groups, section, mobile = false }: { groups: RoleMenu[]; section: string; mobile?: boolean }) {
  const activeGroup = groups.find((g) => g.links.some((link) => link.section === section))?.id;
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([activeGroup ?? groups[0]?.id ?? '']));
  useEffect(() => {
    if (activeGroup) setExpanded((current) => new Set([...current, activeGroup]));
  }, [activeGroup]);
  return <div className="flex flex-col gap-2">
    <a href="/panel" aria-current={section === '' ? 'page' : undefined} className="flex min-h-11 items-center gap-2.5 rounded-[var(--radius-ctl)] px-3 text-[15px] font-semibold text-muted hover:bg-surface-2 aria-[current=page]:bg-surface-3 aria-[current=page]:font-semibold aria-[current=page]:text-ink"><Icon name="home" size={18} />Inicio</a>
    {groups.map((group) => {
      const open = expanded.has(group.id);
      const id = `role-menu-${mobile ? 'mobile' : 'desktop'}-${group.id}`;
      return <div key={group.id} className="rounded-[var(--radius-ctl)] border border-line">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setExpanded((current) => {
          const next = new Set(current);
          if (next.has(group.id)) next.delete(group.id); else next.add(group.id);
          return next;
        })} className={`flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-ctl)] px-3 text-left text-[15px] font-semibold hover:bg-surface-2 ${activeGroup === group.id ? 'text-chrome' : 'text-ink'}`}>
          <Icon name={group.icon} size={18} />
          <span className="flex-1">{group.label}</span>
          <Icon name="chevron" size={18} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        <div id={id} aria-hidden={!open} inert={!open || undefined} className={`disclosure-motion ${open ? 'is-open' : ''}`}>
          <div className="min-h-0 overflow-hidden"><div className="border-t border-line px-1 py-1">
          {group.links.map((link) => <a key={link.href} href={link.href} aria-current={link.section === section ? 'page' : undefined} className={`flex items-center gap-2.5 rounded-[var(--radius-ctl)] px-3 py-2 text-[14px] text-muted hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-surface-3 aria-[current=page]:font-semibold aria-[current=page]:text-ink ${mobile ? 'min-h-12' : 'min-h-10'}`}>
            <Icon name={link.icon} size={18} />{link.label}
          </a>)}
          </div></div>
        </div>
      </div>;
    })}
  </div>;
}
