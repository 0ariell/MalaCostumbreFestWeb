import type { Permission } from '@/lib/domain/permissions';
import type { IconName } from '@/components/ui/Icon';

export interface NavItem {
  section: string;
  label: string;
  /** Nombre corto para la barra inferior del celular. */
  short?: string;
  icon?: IconName;
  /** Alcanza con tener uno de estos permisos. */
  perms: Permission[];
  group: 'Día a día' | 'Configuración' | 'Control';
}

/** Navegación del panel. Cada ítem se muestra solo a quien tiene permiso. */
export const NAV: NavItem[] = [
  { section: '', label: 'Inicio', short: 'Inicio', icon: 'home', perms: ['panel.access'], group: 'Día a día' },
  { section: 'vender', label: 'Vender en efectivo', short: 'Vender', icon: 'plus', perms: ['sales.cash'], group: 'Día a día' },
  { section: 'ventas', label: 'Ventas', short: 'Ventas', icon: 'receipt', perms: ['sales.view_own', 'sales.view_all'], group: 'Día a día' },
  { section: 'listas', label: 'Lista free', short: 'Lista', icon: 'list', perms: ['guests.manage_own', 'guests.view_all'], group: 'Día a día' },
  { section: 'equipo', label: 'Mi equipo', short: 'Equipo', icon: 'users', perms: ['team.manage'], group: 'Día a día' },
  { section: 'caja', label: 'Caja', short: 'Caja', icon: 'wallet', perms: ['sales.cash', 'cash.receive', 'cash.reconcile'], group: 'Día a día' },
  { section: 'publicas', label: 'Públicas', short: 'Públicas', icon: 'users', perms: ['sales.view_all'], group: 'Día a día' },
  { section: 'compradores', label: 'Compradores', perms: ['buyers.view'], group: 'Día a día' },
  { section: 'entradas', label: 'Entradas y tandas', perms: ['config.edit'], group: 'Configuración' },
  { section: 'comisiones', label: 'Comisiones', perms: ['config.edit'], group: 'Configuración' },
  { section: 'barra', label: 'Carta de barra', perms: ['config.edit'], group: 'Configuración' },
  { section: 'evento', label: 'Evento y ajustes', perms: ['config.edit'], group: 'Configuración' },
  { section: 'usuarios', label: 'Usuarios y roles', perms: ['users.manage'], group: 'Control' },
  { section: 'blacklist', label: 'Blacklist', perms: ['blacklist.manage'], group: 'Control' },
  { section: 'auditoria', label: 'Auditoría', perms: ['audit.view'], group: 'Control' },
];

/**
 * Accesos de la barra inferior (celular), en orden de uso por rol.
 * El cuarto lugar siempre es "Más".
 */
export function tabsFor(can: (p: Permission) => boolean): string[] {
  if (can('sales.view_all')) return ['', 'ventas', 'caja'];
  if (can('team.manage')) return ['', 'equipo', 'vender'];
  return ['', 'vender', 'listas'];
}

export const SECTIONS = NAV.map((n) => n.section);
export const href = (section: string) => (section ? `/panel/${section}` : '/panel');
