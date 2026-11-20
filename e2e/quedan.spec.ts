import { test, expect } from '@playwright/test';
import { install } from './mock';

// "Mostrar cuántas quedan" (Panel → Datos del evento → Ajustes de venta): la tanda a la venta dice cuántas quedan.
test('con el ajuste prendido, la web dice cuántas quedan', async ({ page }) => {
  await install(page, { latency: 10, settings: { show_remaining: true } });
  await page.goto('/#entradas');
  await expect(page.getByText(/Quedan? \d+ (QR )?disponibles?/).first()).toBeAttached();
  if (process.env.OUT) { await page.getByText(/Quedan? \d+/).first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.OUT}/quedan.png` }); }
});
test('apagado (por defecto), no dice nada', async ({ page }) => {
  await install(page, { latency: 10 });
  await page.goto('/#entradas');
  await expect(page.getByText('Con consumición').first()).toBeAttached();
  await expect(page.getByText(/Quedan? \d+ (QR )?disponibles?/)).toHaveCount(0);
});
