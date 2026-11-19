import type { Permission } from '@/lib/domain/permissions';
import type { IconName } from '@/components/ui/Icon';
import type { Role } from '@/lib/domain/types';
import type { EventFeatures } from '@/lib/domain/eventFeatures';

export interface NavItem {
  section: string;
  label: string;
  /** Nombre corto para la barra inferior del celular. */
  short?: string;
  icon: IconName;
  /** Alcanza con tener uno de estos permisos. */
  perms: Permission[];
  group: 'Día a día' | 'Mi actividad' | 'Configuración' | 'Control';
  /** Vistas personales: requieren un rol asignado, además del permiso. */
  roles?: Role[];
  /** Tiene su dirección pero no aparece en el menú ni en el buscador (se llega desde otra pantalla). */
  hidden?: boolean;
  /** Solo si la fecha maneja barra, puerta, o alguna de las dos ('scan'). */
  needs?: 'bar' | 'door' | 'scan';
}

/** ¿La fecha abierta maneja lo que esta sección necesita? */
export const featureOk = (item: NavItem, f: EventFeatures) =>
  !item.needs || (item.needs === 'bar' ? f.bar : item.needs === 'door' ? f.door : f.bar || f.door);

export const visibleFor = (item: NavItem, can: (permission: Permission) => boolean, roles: readonly Role[]) =>
  item.perms.some(can) && (!item.roles || item.roles.some((role) => roles.includes(role)));

export const canOpenPanel = (can: (permission: Permission) => boolean) =>
  can('panel.access') || can('door.scan') || can('bar.charge');

/**
 * Navegación del panel. Cada ítem se muestra solo a quien tiene permiso.
 * Plan 14: sin venta en efectivo, listas ni caja de públicas (se vende por link; los regalos van por Beneficios).
 */
export const NAV: NavItem[] = [
  { section: '', label: 'Inicio', short: 'Inicio', icon: 'home', perms: ['panel.access', 'door.scan', 'bar.charge'], group: 'Día a día' },
  { section: 'ventas', label: 'Todas las ventas', short: 'Ventas', icon: 'receipt', perms: ['sales.view_all'], group: 'Día a día' },
  { section: 'transacciones', label: 'Transacciones', short: 'Transacc.', icon: 'list', perms: ['config.edit'], group: 'Día a día' },
  { section: 'escaneos', label: 'Escaneos de QR', short: 'Escaneos', icon: 'scan', perms: ['config.edit'], group: 'Día a día', needs: 'scan' },
  { section: 'links', label: 'Links de venta', short: 'Links', icon: 'share', perms: ['sales.view_own', 'sales.view_all'], group: 'Día a día' },
  { section: 'mi-actividad', label: 'Mi actividad como pública', short: 'Mi actividad', icon: 'star', perms: ['sales.view_own'], roles: ['rrpp', 'organizador'], group: 'Mi actividad' },
  { section: 'mis-ventas', label: 'Mis ventas', icon: 'receipt', perms: ['sales.view_own'], roles: ['rrpp', 'organizador'], group: 'Mi actividad' },
  { section: 'equipo', label: 'Mi equipo de públicas', short: 'Mi equipo', icon: 'users', perms: ['team.manage'], roles: ['organizador'], group: 'Mi actividad' },
  { section: 'ventas-equipo', label: 'Ventas de mi equipo', icon: 'receipt', perms: ['sales.view_team'], roles: ['organizador'], group: 'Mi actividad' },
  { section: 'publicas', label: 'Públicas', short: 'Públicas', icon: 'users', perms: ['sales.view_all'], group: 'Día a día' },
  { section: 'beneficios', label: 'Beneficios y premios', icon: 'star', perms: ['config.edit'], group: 'Día a día' },
  { section: 'personas', label: 'Usuarios registrados', short: 'Usuarios', icon: 'users', perms: ['users.manage'], roles: ['owner'], group: 'Día a día' },
  { section: 'analiticas', label: 'Analíticas de la web', short: 'Analíticas', icon: 'chart', perms: ['users.manage'], roles: ['owner'], group: 'Día a día' },
  { section: 'compradores', label: 'Compradores', icon: 'search', perms: ['buyers.view'], group: 'Día a día' },
  { section: 'estado', label: 'Puesta en marcha', icon: 'check', perms: ['config.edit'], group: 'Configuración', hidden: true },
  { section: 'fechas', label: 'Fechas', icon: 'calendar', perms: ['panel.access', 'door.scan', 'bar.charge'], group: 'Configuración', hidden: true },
  { section: 'nueva-fecha', label: 'Nueva fecha', icon: 'calendar', perms: ['users.manage'], roles: ['owner'], group: 'Configuración', hidden: true },
  { section: 'entradas', label: 'Precios y entradas', short: 'Entradas', icon: 'ticket', perms: ['config.edit'], group: 'Configuración' },
  { section: 'barra', label: 'Barra: carta y ventas', icon: 'glass', perms: ['config.edit'], group: 'Configuración', needs: 'bar' },
  { section: 'evento', label: 'Datos del evento', icon: 'calendar', perms: ['config.edit'], group: 'Configuración' },
  { section: 'pruebas', label: 'Entorno de pruebas', icon: 'settings', perms: ['users.manage'], roles: ['owner'], group: 'Configuración' },
  { section: 'usuarios', label: 'Accesos del equipo', icon: 'key', perms: ['users.manage'], group: 'Control' },
  { section: 'control-barra', label: 'Control de barra', icon: 'wallet', perms: ['config.edit'], group: 'Control', needs: 'bar' },
  { section: 'operacion', label: 'Operación', icon: 'alert', perms: ['operations.manage'], group: 'Control' },
  { section: 'blacklist', label: 'Personas bloqueadas', icon: 'ban', perms: ['blacklist.manage'], group: 'Control' },
  { section: 'auditoria', label: 'Historial de cambios', icon: 'history', perms: ['audit.view'], group: 'Control' },
  { section: 'developer', label: 'Soporte técnico', icon: 'history', perms: ['developer.view'], group: 'Control' },
  { section: 'avisos', label: 'Avisos al celular', short: 'Avisos', icon: 'alert', perms: ['users.manage'], roles: ['owner'], group: 'Control' },
  { section: 'bandeja', label: 'Bandeja de entrada', short: 'Bandeja', icon: 'mail', perms: ['inbox.view'], group: 'Control' },
];

/**
 * Accesos de la barra inferior (celular), en orden de uso por rol.
 * El cuarto lugar siempre es "Más".
 */
export function tabsFor(can: (p: Permission) => boolean): string[] {
  if (can('sales.view_all')) return ['', 'ventas', 'entradas'];
  if (can('team.manage')) return ['', 'equipo', 'mis-ventas'];
  if (can('sales.view_own')) return ['', 'links', 'mis-ventas'];
  return [''];
}

export const SECTIONS = NAV.map((n) => n.section);
export const href = (section: string) => (section ? `/panel/${section}` : '/panel');

export interface RoleMenuLink {
  href: string;
  label: string;
  icon: IconName;
  section?: string;
  /** Subtítulo dentro del menú (solo se muestra si el menú tiene varios). */
  group?: string;
}

export interface RoleMenu {
  id: Role;
  label: string;
  icon: IconName;
  links: RoleMenuLink[];
}

/** Cada función se muestra una sola vez, en el rol más específico disponible. */
export function menusByRole(items: NavItem[], roles: readonly Role[], can: (permission: Permission) => boolean, f: EventFeatures = { bar: true, door: true }): RoleMenu[] {
  const groups: RoleMenu[] = [
    { id: 'rrpp', label: 'Pública', icon: 'share', links: [] },
    { id: 'organizador', label: 'Organizador', icon: 'users', links: [] },
    { id: 'owner', label: 'Owner', icon: 'key', links: [] },
    { id: 'puerta', label: 'Puerta', icon: 'scan', links: [] },
    { id: 'barra', label: 'Barra', icon: 'glass', links: [] },
  ];
  const personal: Role = roles.includes('rrpp') ? 'rrpp' : roles.includes('organizador') ? 'organizador' : 'owner';
  const add = (role: Role, link: RoleMenuLink) => groups.find((g) => g.id === role)!.links.push(link);
  for (const item of items) {
    if (!item.section || item.hidden) continue;
    const role = ['links', 'mi-actividad', 'mis-ventas'].includes(item.section) ? personal
      : ['equipo', 'ventas-equipo'].includes(item.section) ? 'organizador' : 'owner';
    add(role, { href: href(item.section), label: item.label, icon: item.icon, section: item.section, group: item.group });
  }
  if (f.door && can('door.scan')) add(roles.includes('puerta') ? 'puerta' : 'owner', { href: '/staff/puerta', label: 'Control de ingreso', icon: 'scan', group: 'Noche de la fiesta' });
  if (f.bar && can('bar.charge')) add(roles.includes('barra') ? 'barra' : 'owner', { href: '/staff/barra', label: 'Cobrar en barra', icon: 'glass', group: 'Noche de la fiesta' });
  return groups.filter((g) => g.links.length > 0);
}
