import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const json = (b: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;
const row = { promoter_id: 'p-ana', name: 'Ana Pública', entries: 12, checked_in: 0, vip_units: 2, vip_amount: 500000, vip_commission: 50000, goal_reward: 20000, earned: 70000, paid: 0, owed: 70000 };

test('pagarle a una pública en consumo: misma deuda, saldo a su nombre y link para mandarle', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.route(/rpc\/promoter_board/, (r) => r.fulfill(json({ rows: [row] })));
  let sent: any = null;
  await page.route(/rpc\/owner_pay_promoter_credit/, (r) => { sent = JSON.parse(r.request().postData() || '{}'); return r.fulfill(json({ token: 'tok123', payout_id: 'x', benefit_id: 'b', link_id: 'l' })); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/publicas');
  await page.getByRole('button', { name: 'Marcar pagado' }).filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Pagar a Ana Pública' });
  await dialog.getByText('Consumo en la barra').click();
  await dialog.getByLabel('Consumo a cargar').fill('30000');
  await page.screenshot({ path: shot('pago-consumo-390') });
  await dialog.getByRole('button', { name: /Cargar \$30\.000 de consumo/ }).click();
  await expect(page.getByRole('dialog', { name: 'Consumo para Ana Pública' })).toBeVisible();
  await expect(page.getByLabel('Link del consumo')).toHaveValue(/\/beneficio\?c=tok123$/);
  expect(sent).toMatchObject({ p_promoter: 'p-ana', p_amount: 30000 });
});
