import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import '@/styles/member.css';

/** La cuenta y sus premios comparten jerarquía, ritmo y voz de la web. */
export function MemberHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <header className="member-heading"><div className="min-w-0"><h1 className="flyer member-title">{title}</h1><p className="member-subtitle">{subtitle}</p></div>{action && <div className="member-heading-action">{action}</div>}</header>;
}

export function MemberEmptyState({ title, children, action, icon = 'ticket', level = 2 }: { title: string; children: ReactNode; action?: ReactNode; icon?: IconName; level?: 2 | 3 }) {
  const Heading = level === 3 ? 'h3' : 'h2';
  return <div className="member-empty"><Icon name={icon} size={56} className="member-empty-icon" /><div className="member-empty-copy"><Heading className="flyer member-empty-title">{title}</Heading><p className="member-empty-description">{children}</p>{action && <div className="member-empty-action">{action}</div>}</div></div>;
}
