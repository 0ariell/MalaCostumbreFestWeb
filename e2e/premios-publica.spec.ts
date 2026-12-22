import { expect, test } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };

/** Decisión 021: con escalones 2, 4, 6… la pública ve el que puede canjear, solo el próximo y cuántos ya canjeó. */
test('premios por escalones: canjeable, próximo y canjeados', async ({ page, context }) => {
  await login(context, 'rrpp'); await install(page, { persona: 'rrpp', latency: 0 });
  const reply = (body: unknown) => ({ json: body as object, headers: cors });
  const claimed: string[] = [];
  await page.route(/rpc\/promoter_board/, (r) => r.fulfill(reply({ mode: 'acumulado', basis: 'pagadas', rows: [{ promoter_id: 'p', name: 'Pública', entries: 7, checked_in: 0, vip_units: 0, next_goal: null, next_reward: null, reward_points: 5, me: true, vip_commission: 0, goal_reward: 0, earned: 0, paid: 0, owed: 0 }] })));
  await page.route(/rest\/v1\/promoter_goals/, (r) => r.fulfill(reply([2, 4, 6, 8].map((n) => ({ id: `g${n}`, min_count: n, reward: 0, reward_ticket_type_id: 't1', reward_quantity: 1, promoter_id: null, active: true })))));
  await page.route(/rest\/v1\/goal_awards/, (r) => r.fulfill(reply([{ goal_id: 'g2' }])));
  await page.route(/rpc\/claim_goal_reward/, (r) => { claimed.push(JSON.parse(r.request().postData() || '{}').p_goal); return r.fulfill(reply('orden-1')); });
  await page.goto('/panel/mi-actividad');
  await expect(page.getByText('Próximo premio: vas 5 de 6')).toBeVisible();
  await expect(page.getByText('Canjeaste 1 premio')).toBeVisible();
  await expect(page.getByText(/Lleg(aste|ó) a todos los objetivos/)).toHaveCount(0);
  const claim = page.getByRole('button', { name: 'Canjear premio' });
  await expect(claim).toHaveCount(1);
  await page.screenshot({ path: `${process.env.OUT ?? 'test-results'}/premios-publica.png` });
  await claim.click();
  await expect(page.getByText('Canjeaste 2 premios')).toBeVisible();
  await expect(claim).toHaveCount(0);
  expect(claimed).toEqual(['g4']);
});
