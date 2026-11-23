import { describe, expect, it } from 'vitest';
import { can } from '@/lib/domain/permissions';
import type { Role } from '@/lib/domain/types';
import { NAV, canOpenPanel, isGuestOnly, menusByRole, staffTabsFor, tabsFor, visibleFor } from './nav';

const roles: Role[] = ['owner', 'organizador', 'rrpp', 'puerta', 'barra', 'cliente', 'invitado'];
const menu = (assigned: Role[]) => NAV.filter((item) => !item.hidden && visibleFor(item, (p) => can(assigned, p), assigned)).map((item) => item.section);

describe('menús acumulativos por rol', () => {
  it('agregar roles nunca elimina un menú existente, en las 128 combinaciones', () => {
    for (let mask = 0; mask < 1 << roles.length; mask++) {
      const assigned = roles.filter((_, i) => mask & (1 << i));
      for (const role of roles) {
        const combined = menu([...assigned, role]);
        for (const section of menu(assigned)) expect(combined).toContain(section);
      }
    }
  });

  it('Ariel conserva administración, actividad personal y equipo', () => {
    expect(menu(['owner', 'rrpp', 'organizador', 'puerta', 'barra'])).toEqual(expect.arrayContaining(['ventas', 'mi-actividad', 'mis-ventas', 'equipo', 'ventas-equipo', 'usuarios']));
    expect(menu(['owner'])).not.toContain('mi-actividad');
    expect(menu(['owner'])).not.toContain('equipo');
  });

  it('pública y organizador tienen sus vistas sin acceso administrativo', () => {
    expect(menu(['rrpp'])).toEqual(['', 'mi-actividad', 'mis-ventas', 'links']);
    expect(menu(['organizador'])).toEqual(expect.arrayContaining(['mi-actividad', 'mis-ventas', 'equipo', 'ventas-equipo']));
    expect(menu(['organizador'])).not.toContain('usuarios');
  });

  it('puerta y barra acceden al menú del equipo sin permisos de ventas', () => {
    for (const assigned of [['puerta'], ['barra'], ['puerta', 'barra']] as Role[][]) {
      expect(canOpenPanel((p) => can(assigned, p))).toBe(true);
      expect(menu(assigned)).toEqual(['']);
    }
    expect(canOpenPanel((p) => can(['cliente'], p))).toBe(false);
  });

  it('todos los accesos móviles apuntan a secciones visibles', () => {
    for (let mask = 1; mask < 1 << roles.length; mask++) {
      const assigned = roles.filter((_, i) => mask & (1 << i));
      if (!canOpenPanel((p) => can(assigned, p))) continue;
      for (const section of tabsFor((p) => can(assigned, p))) expect(menu(assigned)).toContain(section);
    }
  });

  it('agrupa todos los menús sin duplicarlos en ninguna combinación de roles', () => {
    for (let mask = 1; mask < 1 << roles.length; mask++) {
      const assigned = roles.filter((_, i) => mask & (1 << i));
      const check = (p: Parameters<typeof can>[1]) => can(assigned, p);
      const items = NAV.filter((item) => visibleFor(item, check, assigned));
      const groups = menusByRole(items, assigned, check);
      const links = groups.flatMap((group) => group.links);
      expect(new Set(links.map((link) => link.href)).size).toBe(links.length);
      expect(links.filter((link) => link.section !== undefined).map((link) => link.section).sort()).toEqual(items.filter((item) => item.section && !item.hidden).map((item) => item.section).sort());
      expect(links.some((link) => link.href === '/staff/puerta')).toBe(check('door.scan'));
      expect(links.some((link) => link.href === '/staff/barra')).toBe(check('bar.charge'));
    }
  });

  it('Dueño conserva solo lo que no está en los roles específicos', () => {
    const assigned = roles;
    const check = (p: Parameters<typeof can>[1]) => can(assigned, p);
    const groups = menusByRole(NAV.filter((item) => visibleFor(item, check, assigned)), assigned, check);
    expect(groups.map((group) => group.label)).toEqual(['Pública', 'Organizador', 'Dueño', 'Puerta', 'Barra']);
    expect(groups.find((group) => group.id === 'rrpp')!.links.map((link) => link.section)).toEqual(['mi-actividad', 'mis-ventas', 'links']);
    expect(groups.find((group) => group.id === 'organizador')!.links.map((link) => link.section)).toEqual(['equipo', 'ventas-equipo']);
    expect(groups.find((group) => group.id === 'owner')!.links.every((link) => !['links', 'mi-actividad', 'mis-ventas', 'equipo', 'ventas-equipo'].includes(link.section ?? ''))).toBe(true);
  });

  it('el dueño ve sus secciones agrupadas por tarea, sin íconos repetidos y con las apps de la noche en "La noche"', () => {
    const assigned: Role[] = ['owner'];
    const check = (p: Parameters<typeof can>[1]) => can(assigned, p);
    const [owner] = menusByRole(NAV.filter((item) => visibleFor(item, check, assigned)), assigned, check);
    const groups = owner.links.map((link) => link.group).filter((g, i, all) => g !== all[i - 1]);
    expect(groups).toEqual(['Ventas', 'Entradas y web', 'Equipo', 'Gente', 'La noche', 'La fecha', 'Sistema']);
    expect(owner.links.map((link) => link.label)).toEqual(expect.arrayContaining(['Puesta en marcha', 'Carta de la barra', 'Control de ingreso', 'Cobrar en barra']));
    const icons = [...owner.links.map((link) => link.icon), 'home', 'swap'];
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('ningún menú repite íconos, en ninguna combinación de roles', () => {
    for (let mask = 1; mask < 1 << roles.length; mask++) {
      const assigned = roles.filter((_, i) => mask & (1 << i));
      const check = (p: Parameters<typeof can>[1]) => can(assigned, p);
      for (const group of menusByRole(NAV.filter((item) => visibleFor(item, check, assigned)), assigned, check)) {
        const icons = group.links.map((link) => link.icon);
        expect(new Set(icons).size).toBe(icons.length);
      }
    }
  });

  it('puerta y barra sin ventas tienen su acceso directo abajo, solo si la fecha lo maneja', () => {
    const tabs = (assigned: Role[], f = { bar: true, door: true }) => staffTabsFor((p) => can(assigned, p), f).map((t) => t.href);
    expect(tabs(['puerta'])).toEqual(['/staff/puerta']);
    expect(tabs(['barra'])).toEqual(['/staff/barra']);
    expect(tabs(['puerta', 'barra'])).toEqual(['/staff/puerta', '/staff/barra']);
    expect(tabs(['puerta', 'barra'], { bar: false, door: true })).toEqual(['/staff/puerta']);
    expect(tabs(['owner'])).toEqual([]);
    expect(tabs(['rrpp', 'puerta'])).toEqual([]);
  });

  it('el invitado entra al panel solo a su inicio, sin menús ni accesos de otros', () => {
    const check = (p: Parameters<typeof can>[1]) => can(['invitado'], p);
    expect(canOpenPanel(check)).toBe(true);
    expect(isGuestOnly(check)).toBe(true);
    expect(menu(['invitado'])).toEqual(['']);
    expect(menusByRole(NAV.filter((item) => visibleFor(item, check, ['invitado'])), ['invitado'], check)).toEqual([]);
    expect(tabsFor(check)).toEqual(['']);
    expect(staffTabsFor(check)).toEqual([]);
    // Con otro rol de la fecha, manda el panel de ese rol.
    expect(isGuestOnly((p) => can(['invitado', 'puerta'], p))).toBe(false);
    expect(isGuestOnly((p) => can(['invitado', 'owner'], p))).toBe(false);
  });
});
