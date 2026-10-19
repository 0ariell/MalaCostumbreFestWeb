import { expect, test } from '@playwright/test';
import { USERS } from './mock';

// Una hora sin señal vence el permiso de acceso: la puerta y la barra tienen que seguir andando con lo guardado.
for (const [name, url, title] of [['puerta', '/staff/puerta', /Puerta/], ['barra', '/staff/barra', /Barra/]] as const) {
  test(`${name}: con el permiso vencido y sin internet no pide volver a ingresar`, async ({ page, context }) => {
    const user = USERS.owner;
    await context.addInitScript(([s, r]) => { try { localStorage.setItem('mc-auth-session', s); localStorage.setItem('mc-auth-roles', r); } catch (e) {} }, [
      JSON.stringify({ access_token: 'viejo', refresh_token: 'fake-r', expires_at: Math.floor(Date.now() / 1000) - 2 * 3600, user }),
      JSON.stringify({ userId: user.id, roles: ['puerta', 'barra'], at: Date.now() - 3 * 3600e3 }),
    ]);
    await page.route(/supabase\.co\//, (r) => r.abort());
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByText('Ingresá con el usuario del equipo')).toHaveCount(0);
    await expect(page.getByText('no tiene acceso')).toHaveCount(0);
  });
}
