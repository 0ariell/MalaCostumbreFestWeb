import type { Role } from './types';

/**
 * Matriz de permisos. Es la fuente de verdad para la interfaz (qué se muestra)
 * y la especificación de las políticas RLS en Postgres (qué se puede leer/escribir).
 * La interfaz NUNCA es la barrera de seguridad: ver docs/seguridad.md §3.
 */
export const PERMISSIONS = {
  'panel.access': 'Entrar al panel',
  'sales.view_all': 'Ver todas las ventas y la recaudación',
  'sales.view_team': 'Ver las ventas de su equipo',
  'sales.view_own': 'Ver sus propias ventas',
  'team.manage': 'Gestionar su equipo de públicas',
  'buyers.view': 'Ver compradores',
  'buyers.manage': 'Reenviar, anular y reembolsar',
  'blacklist.manage': 'Gestionar la blacklist',
  'config.edit': 'Configurar evento, entradas, precios y objetivos',
  'users.manage': 'Invitar usuarios y asignar roles',
  'audit.view': 'Ver la auditoría',
  'developer.view': 'Ver los errores técnicos',
  'inbox.view': 'Ver la bandeja de entrada',
  'operations.manage': 'Resolver incidentes, recordatorios y cierre',
  'door.scan': 'Controlar el ingreso',
  'bar.charge': 'Cobrar en la barra',
  'tickets.own': 'Ver y transferir sus entradas',
  'guest.view': 'Mirar solo los datos de la fecha que le prendieron',
} as const;

export type Permission = keyof typeof PERMISSIONS;

/** El dueño tiene todo menos la vista acotada del invitado (él ya ve todo en su panel). */
const ALL = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => p !== 'guest.view');

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ALL,
  organizador: ['panel.access', 'sales.view_team', 'sales.view_own', 'team.manage'],
  rrpp: ['panel.access', 'sales.view_own'],
  puerta: ['door.scan'],
  barra: ['bar.charge'],
  cliente: ['tickets.own'],
  // Solo mira. Qué bloques ve (ventas, ingreso, barra, compradores) lo decide la base en guest_view.
  invitado: ['guest.view'],
};

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  organizador: 'Organizador de públicas',
  rrpp: 'Pública',
  puerta: 'Puerta',
  barra: 'Barra',
  cliente: 'Cliente',
  invitado: 'Invitado',
};

export function can(roles: readonly Role[], perm: Permission): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r].includes(perm));
}

/** Pantalla de inicio después de loguearse, según el rol más alto. */
export function homeFor(roles: readonly Role[]): string {
  if (can(roles, 'panel.access') || can(roles, 'guest.view')) return '/panel';
  if (can(roles, 'door.scan')) return '/staff/puerta';
  if (can(roles, 'bar.charge')) return '/staff/barra';
  return '/mi-cuenta';
}
