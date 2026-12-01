import { test, expect } from '@playwright/test';
import { install, login } from './mock';

// Con sesión iniciada la base manda solo los lugares que quedan: una mesa vendida por la web (cupo agotado) tiene que
// verse "vendida", igual que una vendida por fuera, y nunca "no disponible".
const cors = { 'access-control-allow-origin': '*' };
const EVENT = 'd7138412-78d0-4091-831a-7864c674dc00';
const now = new Date().toISOString();
const mesa = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, event_id: EVENT, name, kind: 'mesa', description: '', people_per_unit: 10, bar_credit: 200000, max_per_order: 1, sort_order: 30, sector: 'vip', vip: true, active: true, sellable: true, group_pass: true, detail: '', updated_at: now, ...extra });
const batch = (id: string, typeId: string, available: number, sales: boolean) => ({ id, ticket_type_id: typeId, name: 'Mesa', sort_order: 1, price: 250000, service_fee: 0, free: false, bar_credit: null, entry_until: null, max_per_dni: null, updated_at: now,
  has_capacity: true, has_sales: sales, available_units: available, quota: available, sold: 0, reserved: 0 });
const T = { gas: 'aaaaaaa3-0000-0000-0000-000000000001', rak: 'aaaaaaa3-0000-0000-0000-000000000002', rep: 'aaaaaaa3-0000-0000-0000-000000000003' };
const EV = { id: EVENT, name: 'Mala Costumbre', starts_at: new Date(Date.now() + 2 * 864e5).toISOString(), venue: 'Sucht', address: 'Calle 1', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', settings: { sector_capacity: { comun: 300, vip: 100 } }, updated_at: now };

test('con sesión: Gasolina (agotada en la web) y Rakata (vendida por fuera) se ven vendidas', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
    event: EV,
    ticket_types: [mesa(T.gas, 'GASOLINA'), mesa(T.rak, 'RAKATA', { sold_outside: true }), mesa(T.rep, 'REPLAY')],
    batches: [batch('bbbbbbb3-0000-0000-0000-000000000001', T.gas, 0, true), batch('bbbbbbb3-0000-0000-0000-000000000002', T.rak, 0, true), batch('bbbbbbb3-0000-0000-0000-000000000003', T.rep, 1, false)],
    orders: [], tickets: [], wallets: [], secrets: {}, roles: [],
  }) }));
  await page.goto('/');
  // El mapa solo sale con el plano de Sucht cargado (settings.venuePlan): se revisa la lista de mesas del VIP.
  await page.getByRole('button', { name: 'VIP', exact: true }).click();
  const sold = page.getByRole('region', { name: /vendidas/i });
  await expect(sold.getByText('GASOLINA')).toBeVisible();
  await expect(sold.getByText('RAKATA')).toBeVisible();
  await expect(sold.getByText('Vendida')).toHaveCount(2);
  await expect(sold.getByText('REPLAY')).toHaveCount(0);
  await expect(page.getByText(/no disponible/i)).toHaveCount(0);
});
