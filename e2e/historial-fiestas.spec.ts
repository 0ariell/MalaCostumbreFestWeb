import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const OLD = 'aa000000-0000-4000-8000-000000000099';
const cors = { 'access-control-allow-origin': '*' };

test('Mi cuenta abre la fiesta anterior cuando la portada cambió', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { latency: 0 });
  await page.route(/rpc\/my_purchase_events/, (route) => route.fulfill({ headers: cors, json: [
    { id: OLD, name: 'Fecha anterior', venue: 'Club Anterior', starts_at: '2026-10-17T02:00:00Z', ends_at: '2026-10-17T10:00:00Z' },
  ] }));
  await page.route(/rpc\/my_bootstrap/, (route) => {
    const requested = route.request().postDataJSON()?.p_event;
    return route.fulfill({ headers: cors, json: {
      event: { id: requested, name: 'Mala Costumbre', venue: requested === OLD ? 'Club Anterior' : 'Club Nuevo',
        starts_at: '2026-10-17T02:00:00Z', status: requested === OLD ? 'finalizado' : 'en_venta', settings: {} },
      orders: [], tickets: [], ticket_types: [], batches: [], wallets: [], secrets: {},
    } });
  });
  await page.goto('/mi-cuenta#compras');
  await expect(page).toHaveURL(new RegExp(`mi-cuenta\\?fecha=${OLD}#compras`));
  await expect(page.getByRole('link', { name: /Club Anterior/ })).toHaveAttribute('aria-current', 'page');
});
