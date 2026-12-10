import type { Permission } from '@/lib/domain/permissions';
import type { IconName } from '@/components/ui/Icon';
import type { Role } from '@/lib/domain/types';
import type { EventFeatures } from '@/lib/domain/eventFeatures';

/** Grupos del menú, por tarea (DESIGN.md · Navegación). "Mi actividad" es lo personal de públicas y organizadores. */
export type NavGroup = 'Inicio' | 'Mi actividad' | 'Ventas' | 'Entradas y web' | 'Equipo' | 'Gente' | 'La noche' | 'La fecha' | 'Sistema';

export interface NavItem {
  section: string;
  label: string;
  /** Nombre corto para la barra inferior del celular. */
  short?: string;
  icon: IconName;
  /** Alcanza con tener uno de estos permisos. */
  perms: Permission[];
  group: NavGroup;
  /** Vistas personales: requieren un rol asignado, además del permiso. */
  roles?: Role[];
  /** Tiene su dirección pero no aparece en el menú (se llega desde otra pantalla). */
  hidden?: boolean;
  /** Aunque no esté en el menú, el buscador la encuentra. */
  findable?: boolean;
  /** Solo si la fecha maneja barra, puerta, o alguna de las dos ('scan'). */
  needs?: 'bar' | 'door' | 'scan';
}

/** ¿La fecha abierta maneja lo que esta sección necesita? */
export const featureOk = (item: NavItem, f: EventFeatures) =>
  !item.needs || (item.needs === 'bar' ? f.bar : item.needs === 'door' ? f.door : f.bar || f.door);

export const visibleFor = (item: NavItem, can: (permission: Permission) => boolean, roles: readonly Role[]) =>
  item.perms.some(can) && (!item.roles || item.roles.some((role) => roles.includes(role)));

export const canOpenPanel = (can: (permission: Permission) => boolean) =>
  can('panel.access') || can('door.scan') || can('bar.charge') || can('guest.view');

/** Solo invitado: su inicio es "Lo que podés ver" y no tiene menús de lo que no puede usar. */
export const isGuestOnly = (can: (permission: Permission) => boolean) =>
  can('guest.view') && !can('panel.access') && !can('door.scan') && !can('bar.charge');

/**
 * Navegación del panel. Cada ítem se muestra solo a quien tiene permiso.
 * Plan 14: sin venta en efectivo, listas ni caja de públicas (se vende por link; los regalos van por Beneficios).
 */
export const NAV: NavItem[] = [
  { section: '', label: 'Inicio', short: 'Inicio', icon: 'home', perms: ['panel.access', 'door.scan', 'bar.charge', 'guest.view'], group: 'Inicio' },
  // Lo personal de públicas y organizadores (en su propio menú cuando además son dueños).
  { section: 'mi-actividad', label: 'Mi actividad como pública', short: 'Mi actividad', icon: 'star', perms: ['sales.view_own'], roles: ['rrpp', 'organizador'], group: 'Mi actividad' },
  { section: 'mis-ventas', label: 'Mis ventas', icon: 'receipt', perms: ['sales.view_own'], roles: ['rrpp', 'organizador'], group: 'Mi actividad' },
  { section: 'equipo', label: 'Mi equipo de públicas', short: 'Mi equipo', icon: 'userCheck', perms: ['team.manage'], roles: ['organizador'], group: 'Mi actividad' },
  { section: 'ventas-equipo', label: 'Ventas de mi equipo', icon: 'trending', perms: ['sales.view_team'], roles: ['organizador'], group: 'Mi actividad' },
  // Del dueño, agrupado por tarea.
  { section: 'ventas', label: 'Todas las ventas', short: 'Ventas', icon: 'receipt', perms: ['sales.view_all'], group: 'Ventas' },
  { section: 'transacciones', label: 'Transacciones', short: 'Transacc.', icon: 'list', perms: ['config.edit'], group: 'Ventas' },
  { section: 'compradores', label: 'Compradores', icon: 'search', perms: ['buyers.view'], group: 'Ventas' },
  { section: 'links', label: 'Links de venta', short: 'Links', icon: 'share', perms: ['sales.view_own', 'sales.view_all'], group: 'Ventas' },
  { section: 'entradas', label: 'Precios y entradas', short: 'Entradas', icon: 'ticket', perms: ['config.edit'], group: 'Entradas y web' },
  { section: 'beneficios', label: 'Beneficios y premios', icon: 'gift', perms: ['config.edit'], group: 'Entradas y web' },
  { section: 'editar-web', label: 'Editar la web', short: 'Web', icon: 'globe', perms: ['users.manage'], roles: ['owner'], group: 'Entradas y web' },
  { section: 'analiticas', label: 'Analíticas de la web', short: 'Analíticas', icon: 'chart', perms: ['users.manage'], roles: ['owner'], group: 'Entradas y web' },
  { section: 'publicas', label: 'Públicas', short: 'Públicas', icon: 'users', perms: ['sales.view_all'], group: 'Equipo' },
  { section: 'usuarios', label: 'Accesos del equipo', icon: 'key', perms: ['users.manage'], group: 'Equipo' },
  { section: 'personas', label: 'Usuarios registrados', short: 'Usuarios', icon: 'user', perms: ['users.manage'], roles: ['owner'], group: 'Gente' },
  { section: 'blacklist', label: 'Personas bloqueadas', icon: 'ban', perms: ['blacklist.manage'], group: 'Gente' },
  { section: 'escaneos', label: 'Escaneos de QR', short: 'Escaneos', icon: 'scan', perms: ['config.edit'], group: 'La noche', needs: 'scan' },
  { section: 'control-barra', label: 'Control de barra', icon: 'wallet', perms: ['config.edit'], group: 'La noche', needs: 'bar' },
  { section: 'barra', label: 'Carta de la barra', short: 'Carta', icon: 'glass', perms: ['config.edit'], group: 'La noche', needs: 'bar' },
  { section: 'celulares', label: 'Celulares de puerta y barra', short: 'Celulares', icon: 'phone', perms: ['operations.manage'], group: 'La noche', needs: 'scan' },
  { section: 'operacion', label: 'Operación', icon: 'alert', perms: ['operations.manage'], group: 'La noche' },
  { section: 'evento', label: 'Datos del evento', icon: 'calendar', perms: ['config.edit'], group: 'La fecha' },
  { section: 'estado', label: 'Puesta en marcha', icon: 'check', perms: ['config.edit'], group: 'La fecha' },
  { section: 'fechas', label: 'Cambiar de fecha', short: 'Fechas', icon: 'swap', perms: ['panel.access', 'door.scan', 'bar.charge', 'guest.view'], group: 'La fecha', hidden: true, findable: true },
  { section: 'nueva-fecha', label: 'Nueva fecha', icon: 'calendarPlus', perms: ['users.manage'], roles: ['owner'], group: 'La fecha', hidden: true, findable: true },
  { section: 'avisos', label: 'Avisos al celular', short: 'Avisos', icon: 'bell', perms: ['users.manage'], roles: ['owner'], group: 'Sistema' },
  { section: 'bandeja', label: 'Bandeja de entrada', short: 'Bandeja', icon: 'inbox', perms: ['inbox.view'], group: 'Sistema' },
  { section: 'auditoria', label: 'Historial de cambios', icon: 'history', perms: ['audit.view'], group: 'Sistema' },
  { section: 'pruebas', label: 'Entorno de pruebas', icon: 'settings', perms: ['users.manage'], roles: ['owner'], group: 'Sistema' },
  { section: 'developer', label: 'Soporte técnico', icon: 'wrench', perms: ['developer.view'], group: 'Sistema' },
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

export interface StaffTab { href: string; short: string; icon: IconName }

/**
 * Puerta y barra sin ventas: un acceso directo a su app en la barra inferior, además de Inicio y Más.
 * Solo si la fecha maneja puerta o barra (igual que en el menú).
 */
export function staffTabsFor(can: (p: Permission) => boolean, f: EventFeatures = { bar: true, door: true }): StaffTab[] {
  if (can('sales.view_all') || can('sales.view_own') || can('team.manage')) return [];
  const tabs: StaffTab[] = [];
  if (f.door && can('door.scan')) tabs.push({ href: '/staff/puerta', short: 'Ingreso', icon: 'door' });
  if (f.bar && can('bar.charge')) tabs.push({ href: '/staff/barra', short: 'Barra', icon: 'coins' });
  return tabs;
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
    { id: 'owner', label: 'Dueño', icon: 'key', links: [] },
    { id: 'puerta', label: 'Puerta', icon: 'door', links: [] },
    { id: 'barra', label: 'Barra', icon: 'glass', links: [] },
  ];
  const personal: Role = roles.includes('rrpp') ? 'rrpp' : roles.includes('organizador') ? 'organizador' : 'owner';
  // Las apps de la noche van junto al resto de "La noche" (después de su último link), no al final del menú.
  const add = (role: Role, link: RoleMenuLink) => {
    const list = groups.find((g) => g.id === role)!.links;
    const last = list.map((l) => l.group).lastIndexOf(link.group);
    if (link.section === undefined && last >= 0) list.splice(last + 1, 0, link); else list.push(link);
  };
  for (const item of items) {
    if (!item.section || item.hidden) continue;
    const role = ['links', 'mi-actividad', 'mis-ventas'].includes(item.section) ? personal
      : ['equipo', 'ventas-equipo'].includes(item.section) ? 'organizador' : 'owner';
    // En el menú de una pública u organizador, "Links de venta" es parte de su actividad.
    const group = role !== 'owner' && item.section === 'links' ? 'Mi actividad' : item.group;
    add(role, { href: href(item.section), label: item.label, icon: item.icon, section: item.section, group });
  }
  if (f.door && can('door.scan')) add(roles.includes('puerta') ? 'puerta' : 'owner', { href: '/staff/puerta', label: 'Control de ingreso', icon: 'door', group: 'La noche' });
  if (f.bar && can('bar.charge')) add(roles.includes('barra') ? 'barra' : 'owner', { href: '/staff/barra', label: 'Cobrar en barra', icon: 'coins', group: 'La noche' });
  return groups.filter((g) => g.links.length > 0);
}
