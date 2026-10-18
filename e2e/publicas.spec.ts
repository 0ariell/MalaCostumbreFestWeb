import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const board = (owner: boolean) => ({ mode: 'mayor', basis: 'pagadas', rows: [
  { promoter_id: 'p1', name: 'Juana', entries: 9, checked_in: 0, vip_units: 1, next_goal: 10, next_reward: 20000, me: !owner,
    ...(owner || true ? { vip_amount: 200000, vip_commission: 20000, goal_reward: 0, earned: 20000, paid: 0, owed: 20000 } : {}) },
  { promoter_id: 'p2', name: 'Tomi', entries: 4, checked_in: 0, vip_units: 0, next_goal: 10, next_reward: 20000, me: false,
    ...(owner ? { vip_amount: 0, vip_commission: 0, goal_reward: 0, earned: 0, paid: 0, owed: 0 } : {}) },
] });

test('dueño: ranking con la plata, objetivo nuevo y pago registrado', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let goal: Record<string, unknown> | null = null;
  let payout: Record<string, unknown> | null = null;
  await page.route(/rpc\/promoter_board/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(board(true)) }));
  await page.route(/rest\/v1\/promoter_goals/, (r) => {
    if (r.request().method() === 'POST') { goal = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 201, contentType: 'application/json', headers: cors, body: '[{}]' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(goal ? [{ id: 'g1', min_count: 10, reward: 20000, promoter_id: null, active: true }] : []) });
  });
  await page.route(/rpc\/owner_pay_promoter/, (r) => { payout = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '"pago-1"' }); });
  await page.goto('/panel/publicas');
  await expect(page.getByText('¡Le falta 1!')).toBeVisible();
  await expect(page.getByText(/debe \$\s?20\.000/)).toBeVisible();
  await page.getByRole('button', { name: 'Agregar objetivo' }).click();
  await expect.poll(() => goal?.min_count).toBe(10);
  await page.getByRole('button', { name: 'Marcar pagado' }).click();
  await page.getByRole('button', { name: 'Registrar pago' }).click();
  await expect.poll(() => payout?.p_amount).toBe(20000);
});
