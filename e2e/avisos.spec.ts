import { test, expect } from '@playwright/test';
import { install, login } from './mock';

// Avisos al celular: solo dueños, con el interruptor para activarlos en este celular.
if (process.env.VW) test.use({ viewport: { width: Number(process.env.VW), height: 900 } });

test('el dueño ve "Avisos al celular" y puede activarlos', async ({ page, context }) => {
  await login(context, 'owner');
  // El navegador de pruebas arranca con las notificaciones bloqueadas: se simula que la persona todavía no decidió.
  await page.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
  await install(page, { persona: 'owner', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.goto('/panel/avisos');
  await expect(page.getByRole('heading', { name: 'Avisos al celular' })).toBeVisible();
  await expect(page.getByRole('switch', { name: /Avisos en este celular/ })).not.toBeChecked();
  await expect(page.getByText('💸 Venta · $20.000')).toBeVisible();
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/avisos-${page.viewportSize()!.width}.png`, fullPage: true });
});

test('una pública no tiene la sección de avisos', async ({ page, context }) => {
  await login(context, 'rrpp');
  await install(page, { persona: 'rrpp', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.goto('/panel/avisos');
  await expect(page.getByText('No tenés acceso a esta sección.')).toBeVisible();
});
