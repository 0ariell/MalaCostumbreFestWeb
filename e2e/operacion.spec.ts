import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const snapshot = {
  event: { name: 'Mala Costumbre', status: 'en_venta', starts_at: '2026-11-21T02:00:00.000Z' },
  incidents: [
    { id: 'mail:1', kind: 'correo', title: 'Correo que no salió', detail: 'cliente@example.com · Proveedor no disponible', severity: 'alta', created_at: '2026-11-20T17:00:00Z', href: '/panel/operacion', manual: false, resolved_at: null },
    { id: 'manual-1', kind: 'manual', title: 'Falta confirmar seguridad', detail: 'Llamar al encargado', severity: 'media', created_at: '2026-11-20T16:00:00Z', href: null, manual: true, resolved_at: null },
  ],
  reminders: [
    { id: 'reminder-1', title: 'Confirmar personal de puerta', detail: 'Son cuatro personas', recipient_email: 'owner@example.com', remind_at: '2026-11-20T18:00:00Z', completed_at: null, cancelled_at: null, queued_at: null },
  ],
  active_non_owner_accesses: 6,
  pending_invitations: 2,
};

test('operación reúne incidentes, recordatorios y exige la frase para cerrar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 10 });
  await page.route(/rpc\/owner_operations$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(snapshot) }));
  await page.route(/rpc\/owner_close_event$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accesses_revoked: 6, invitations_revoked: 2, reminders_cancelled: 1 }) }));
  await page.route(/rpc\/owner_event_devices$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/panel/operacion');

  await expect(page.getByRole('heading', { name: 'Operación' })).toBeVisible();
  await expect(page.getByText('Ningún celular conectado esta noche.')).toBeVisible();
  await expect(page.getByText('Correo que no salió')).toBeVisible();
  await expect(page.getByText('Confirmar personal de puerta')).toBeVisible();
  await expect(page.getByText('6 invitaciones pendientes')).toHaveCount(0);
  await expect(page.getByText('2 invitaciones pendientes', { exact: true })).toBeVisible();

  const close = page.getByRole('button', { name: 'Finalizar evento y retirar accesos' });
  await expect(close).toBeDisabled();
  await page.getByLabel(/Escribí “FINALIZAR Mala Costumbre”/).fill('FINALIZAR Mala Costumbre');
  await expect(close).toBeEnabled();
  await page.screenshot({ path: 'test-results/operacion-mobile.png', fullPage: true });
});

test('operación conserva la jerarquía y no desborda en escritorio', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/owner_operations$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(snapshot) }));
  await page.goto('/panel/operacion');
  await expect(page.getByRole('heading', { name: 'Operación' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/operacion-desktop.png', fullPage: true });
});
