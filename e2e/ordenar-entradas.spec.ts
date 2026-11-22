import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;

for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`ordenar entradas: se suben y bajan por sector y se guarda en una sola vez (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    const calls: any[] = [];
    await page.route(/rpc\/reorder_ticket_types$/, (r) => { calls.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, headers: cors, body: '' }); });
    await page.setViewportSize(size);
    await page.goto('/panel/entradas');
    await page.getByRole('button', { name: 'Más opciones de entradas' }).click();
    await page.getByRole('menuitem', { name: /^Ordenar/ }).click();
    const vip = page.getByRole('list', { name: 'Orden de VIP' });
    const names = () => vip.getByRole('listitem').locator('span.block.truncate').allInnerTexts();
    const before = await names();
    const second = before[1];
    await expect(page.getByRole('button', { name: 'Guardar orden' })).toBeDisabled();
    await page.getByRole('button', { name: `Subir ${second}` }).click();
    expect((await names())[0]).toBe(second);
    // Con el teclado: el foco queda en la entrada que se movió.
    await expect(page.getByRole('button', { name: `Bajar ${second}` })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await page.screenshot({ path: shot(`ordenar-entradas-${size.width}`), fullPage: true });
    await page.getByRole('button', { name: 'Guardar orden' }).click();
    await expect.poll(() => calls.length).toBe(1);
    const ids: string[] = calls[0].p_ids;
    expect(new Set(ids).size).toBe(ids.length);
    await expect(page.getByRole('button', { name: 'Nueva entrada' })).toBeVisible();
  });
}
