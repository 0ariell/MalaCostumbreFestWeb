import { test, expect, type Route } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ID } from './fixtures/ids';

// F7.2 · QR firmados: el dueño elige por fecha qué QR acepta la puerta.
test('Datos del evento: elegir "Solo nuevos" pide confirmación y llama a la base', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const calls: unknown[] = [];
  await page.route(/rest\/v1\/rpc\/owner_set_qr_mode(\?|$)/, (r: Route) => {
    calls.push(r.request().postDataJSON());
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: 'null' });
  });
  await page.goto('/panel/evento');
  const group = page.getByRole('group', { name: 'Qué QR acepta esta fecha' });
  await group.scrollIntoViewIfNeeded();
  await expect(group.getByRole('radio', { name: /Nuevos y viejos/ })).toBeChecked();

  await group.getByText('Solo nuevos').click();
  await expect(page.getByRole('dialog')).toContainText('dejan de servir');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  expect(calls).toHaveLength(0);

  await group.getByText('Solo nuevos').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Solo nuevos' }).click();
  await expect.poll(() => calls).toEqual([{ p_event: EVENT_ID, p_mode: 'solo' }]);
  await expect(page.getByText('Las puertas lo toman al actualizar la lista')).toBeVisible();

  // Volver a "Como antes" no pide confirmación.
  await group.getByText('Como antes').click();
  await expect.poll(() => calls.length).toBe(2);
});
