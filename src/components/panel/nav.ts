import type { Permission } from '@/lib/domain/permissions';

export interface NavItem {
  section: string;
  label: string;
  /** Alcanza con tener uno de estos permisos. */
  perms: Permission[];
  group: 'Operación' | 'Gente' | 'Plata' | 'Configuración' | 'Control';
}

/** Navegación del panel. Cada ítem se muestra solo a quien tiene permiso. */
export const NAV: NavItem[] = [
  { section: '', label: 'Resumen', perms: ['panel.access'], group: 'Operación' },
  { section: 'vender', label: 'Vender en efectivo', perms: ['sales.cash'], group: 'Operación' },
  { section: 'ventas', label: 'Ventas', perms: ['sales.view_own', 'sales.view_all'], group: 'Operación' },
  { section: 'listas', label: 'Listas free', perms: ['guests.manage_own', 'guests.view_all'], group: 'Operación' },
  { section: 'equipo', label: 'Mi equipo', perms: ['team.manage'], group: 'Gente' },
  { section: 'publicas', label: 'Públicas', perms: ['sales.view_all'], group: 'Gente' },
  { section: 'compradores', label: 'Compradores', perms: ['buyers.view'], group: 'Gente' },
  { section: 'caja', label: 'Caja', perms: ['sales.cash', 'cash.receive', 'cash.reconcile'], group: 'Plata' },
  { section: 'comisiones', label: 'Comisiones', perms: ['config.edit'], group: 'Plata' },
  { section: 'entradas', label: 'Entradas y tandas', perms: ['config.edit'], group: 'Configuración' },
  { section: 'barra', label: 'Barra', perms: ['config.edit'], group: 'Configuración' },
  { section: 'evento', label: 'Evento y ajustes', perms: ['config.edit'], group: 'Configuración' },
  { section: 'usuarios', label: 'Usuarios y roles', perms: ['users.manage'], group: 'Control' },
  { section: 'blacklist', label: 'Blacklist', perms: ['blacklist.manage'], group: 'Control' },
  { section: 'auditoria', label: 'Auditoría', perms: ['audit.view'], group: 'Control' },
];

export const SECTIONS = NAV.map((n) => n.section);
export const href = (section: string) => (section ? `/panel/${section}` : '/panel');
