import { test, expect } from '@playwright/test';
import { install, login } from './mock';

// Ninguna pantalla puede ser más ancha que el celular, aunque haya textos largos sin espacios
// (un historial con todos los ajustes, un alias, un mail). Caso real: el inicio del panel se cortaba.
const cors = { 'access-control-allow-origin': '*' };
const E = 'd7138412-78d0-4091-831a-7864c674dc00';
const LONG = 'mala.costumbre.alias.larguisimo.sin.espacios.para.romper.el.ancho';
const before = { mp_fee_pct: 0, transfer_alias: null, sector_capacity: { vip: 100, comun: 300 }, qr_rotation_seconds: 30 };
const after = { ...before, transfer_alias: LONG, goal_mode: 'mayor', goal_basis: 'pagadas', transfer_reservation_minutes: 120 };
const AUDIT = [
  { id: 2, event_id: E, at: new Date().toISOString(), actor_id: null, action: 'update', entity: 'events', entity_id: E, detail: { cambios: { settings: [before, after] } } },
  { id: 1, event_id: E, at: new Date().toISOString(), actor_id: null, action: 'legacy', entity: 'x', entity_id: null, detail: LONG.repeat(3) },
];
const PAGES = ['/', '/checkout', '/mi-cuenta', '/cornudos', '/beneficio', '/panel', '/panel/ventas', '/panel/publicas', '/panel/beneficios', '/panel/compradores', '/panel/estado', '/panel/entradas',
  '/panel/comisiones', '/panel/barra', '/panel/evento', '/panel/usuarios', '/panel/blacklist', '/panel/auditoria', '/staff/puerta', '/staff/barra'];

// En un celular, si algo es más ancho que la pantalla el navegador "aleja" toda la página (innerWidth crece):
// por eso se compara contra el ancho real del teléfono, no contra lo que informa la página.
const PHONE = 360;

for (const url of PAGES) {
  test(`sin desborde horizontal en el celular: ${url}`, async ({ page, context }) => {
    await page.setViewportSize({ width: PHONE, height: 800 });
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 });
    await page.route(/rest\/v1\/audit_log/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(AUDIT) }));
    await page.goto(url);
    await page.waitForTimeout(800);
    // El body recorta lo que sobra (overflow-x: clip), así que no alcanza con mirar el ancho de la página:
    // se busca cualquier elemento visible que termine más allá del borde derecho (salvo dentro de algo con scroll propio).
    const cut = await page.evaluate((w) => {
      // Contenido dentro de un contenedor que recorta o scrollea y que sí entra en la pantalla (una tabla con scroll): está bien.
      const scrolls = (el: Element | null): boolean => {
        for (let e = el; e && e !== document.body; e = e.parentElement) {
          const o = getComputedStyle(e).overflowX;
          if (o !== 'visible' && o !== 'clip' && e.getBoundingClientRect().right <= w + 1) return true;
        }
        return false;
      };
      return [...document.querySelectorAll('body *')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > w + 1; })
        .filter((el) => !scrolls(el.parentElement) && !el.closest('.sr-only,[aria-hidden="true"],dialog:not([open])'))
        .slice(0, 3).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} → ${Math.round(el.getBoundingClientRect().right - w)}px`);
    }, PHONE);
    expect(await page.evaluate(() => window.innerWidth), `${url} se alejó: hay algo más ancho que el celular`).toBe(PHONE);
    expect(cut, `${url}: elementos que se salen de la pantalla`).toEqual([]);
  });
}
