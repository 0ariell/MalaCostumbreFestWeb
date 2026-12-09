import { expect, test } from '@playwright/test';
import { install, login } from '../mock';
import { realCatalog } from '../fixtures/catalog';
import { EVENT_ID } from '../fixtures/ids';
// Recorrido visual (no es una prueba): capturas de todas las pantallas públicas, en celular y compu.
// TOUR=1 OUT=/carpeta npx playwright test e2e/tour   (con `npm run build` antes)
const OUT = process.env.OUT || '/tmp/claude-0/tour';
const cors = { 'access-control-allow-origin': '*' };
const VP = [{ n: 'm', w: 390, h: 844 }, { n: 'd', w: 1440, h: 900 }];
const shot = (page: any, name: string, full = true) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });

for (const vp of VP) {
  test(`portada-${vp.n}`, async ({ page }) => {
    page.setDefaultTimeout(4000);
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
    await page.goto('/'); await page.locator('main h1:visible').waitFor();
    const access = page.locator('summary.account-enter');
    await access.press('Enter');
    await page.getByRole('link', { name: 'Iniciar sesión' }).waitFor();
    await shot(page, `${vp.n}-acceder`, false);
    await page.keyboard.press('Escape');
    // En la compu la historia no se muestra (va la portada de dos columnas): una captura alcanza.
    const n = vp.n === 'd' ? 1 : await page.locator('.story-track > *').count();
    for (let i = 0; i < n; i++) {
      if (vp.n === 'm') {
        const chapter = page.getByRole('navigation', { name: 'Capítulos' }).getByRole('button').nth(i);
        await chapter.click();
        await expect(chapter).toHaveAttribute('aria-current', 'step');
      }
      if (i === 1) await page.getByRole('button', { name: /^Agregar/ }).first().click().catch(() => {});
      if (i === 2) await page.getByRole('button', { name: 'Reservar LA MALA' }).click().catch(() => {});
      await shot(page, `${vp.n}-home-${i}`, false);
    }
    await shot(page, `${vp.n}-home-full`);
  });
  for (const [name, url, who] of [['checkout-vacio', '/checkout', 'cliente'], ['cuenta', '/mi-cuenta', 'cliente'], ['premios', '/premios', 'cliente'], ['qr', '/qr#MC1.aaaaaaaa-0000-0000-0000-000000000001.S.aaaaaaaaaaaa', ''], ['login', '/login', ''], ['registro', '/registro', ''], ['restablecer', '/restablecer', ''], ['cornudos', '/cornudos', ''], ['arrepentimiento', '/arrepentimiento', ''], ['terminos', '/terminos', ''], ['privacidad', '/privacidad', ''], ['404', '/no-existe', '']] as const) {
    test(`${name}-${vp.n}`, async ({ page, context }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      if (who) await login(context, who as 'cliente');
      await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
      await page.goto(url); await page.waitForTimeout(1300);
      await shot(page, `${vp.n}-${name}`);
    });
  }
  test(`cuenta-llena-${vp.n}`, async ({ page, context }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await login(context, 'cliente');
    await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
    const U = '11111111-1111-1111-1111-111111111111', E = EVENT_ID, now = new Date().toISOString();
    const tk = (id: string, type: string, batch: string, extra: Record<string, unknown> = {}) => ({ id, order_id: 'o1', event_id: E, ticket_type_id: type, batch_id: batch, owner_id: U, holder_name: 'Lucía Fernández', holder_dni: '40123456', status: 'valida', transfers: 0, pass_id: null, wallet_id: null, updated_at: now, ...extra });
    const tickets = [tk('aaaaaaaa-0000-0000-0000-000000000001', 't-ent', 't-ent-b1', { wallet_id: 'w1' }), tk('aaaaaaaa-0000-0000-0000-000000000010', 't-m5', 't-m5-b0', { wallet_id: 'w2' }),
      ...[1, 2, 3].map((i) => tk(`aaaaaaaa-0000-0000-0000-00000000001${i}`, 't-m5', 't-m5-b0', { pass_id: 'aaaaaaaa-0000-0000-0000-000000000010', holder_name: 'Invitado' }))];
    await page.route(/rpc\/my_bootstrap/, async (r) => {
      const { EVENT_ROW, TYPES } = await import('../fixtures/catalog');
      r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ event: EVENT_ROW, ticket_types: TYPES.map(({ batches, ...t }) => t), batches: TYPES.flatMap((t) => t.batches),
        orders: [{ id: 'o1', event_id: E, buyer_id: U, buyer_name: 'Lucía Fernández', status: 'pagada', total: 210000, subtotal: 210000, fees: 0, created_at: now, pay_method: 'mp', items: [{ order_id: 'o1', ticket_type_id: 't-ent', batch_id: 't-ent-b1', quantity: 1, unit_price: 10000, unit_fee: 0 }, { order_id: 'o1', ticket_type_id: 't-m5', batch_id: 't-m5-b0', quantity: 1, unit_price: 200000, unit_fee: 0 }] }],
        tickets, wallets: [{ id: 'w1', event_id: E, ticket_id: tickets[0]!.id, owner_id: U, initial: 10000, balance: 6500, updated_at: now }, { id: 'w2', event_id: E, ticket_id: tickets[1]!.id, owner_id: U, initial: 180000, balance: 180000, updated_at: now }],
        secrets: Object.fromEntries(tickets.map((t) => [t.id, 'secret-' + t.id])), roles: [] }) });
    });
    await page.goto('/mi-cuenta'); await page.waitForTimeout(1800);
    await shot(page, `${vp.n}-cuenta-llena`);
  });
  test(`checkout-${vp.n}`, async ({ page, context }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await login(context, 'cliente');
    await context.addInitScript(() => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ 't-ent': 2 })));
    await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
    await page.route(/functions\/v1\/crear-pago/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ orderId: 'cccccccc-0000-0000-0000-0000000000f2', total: 20000, transfer: { code: 'MC-48213', total: 20000, reserved_until: new Date(Date.now() + 72e5).toISOString(), alias: 'mala.costumbre.mp' } }) }));
    await page.route(/rest\/v1\/orders\?id=eq/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ status: 'pendiente', total: 20000, buyer_email: 'lucia@example.com', pay_method: 'transferencia', short_code: 'MC-48213', reserved_until: new Date(Date.now() + 72e5).toISOString(), transfer_reported_at: null }]) }));
    page.setDefaultTimeout(5000);
    await page.goto('/checkout'); await page.waitForTimeout(1300);
    await shot(page, `${vp.n}-checkout`);
    await page.getByRole('radio', { name: /Transferencia/ }).click().catch(() => {});
    await page.check('#co-terms').catch(() => {});
    await page.getByRole('button', { name: /Reservar y transferir/ }).click().catch(() => {});
    await page.waitForTimeout(1300);
    await shot(page, `${vp.n}-checkout-transferencia`);
  });
  test(`resultado-${vp.n}`, async ({ page, context }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await login(context, 'cliente');
    await install(page, { persona: 'cliente', latency: 0, orderStatus: ['pagada'] }); await realCatalog(page);
    await page.goto('/checkout?orden=cccccccc-0000-0000-0000-000000000099'); await page.waitForTimeout(1800);
    await shot(page, `${vp.n}-checkout-pagada`);
  });
  test(`beneficio-${vp.n}`, async ({ page, context }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await login(context, 'cliente');
    await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
    await page.route(/rpc\/benefit_preview/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ state: 'disponible', title: 'Sorteo historia', kind: 'entrada', quantity: 2, type_name: 'Voucher VIP', mine: false }) }));
    await page.goto('/beneficio?c=abc123'); await page.waitForTimeout(1300);
    await shot(page, `${vp.n}-beneficio`);
  });
}
