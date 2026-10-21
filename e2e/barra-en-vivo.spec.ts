import { expect, test, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const EVENT = 'd7138412-78d0-4091-831a-7864c674dc00';
const SHIFT = 'a1b2c3d4-0000-4000-8000-000000000001';
const ok = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const shot = (n: string) => process.env.OUT ? `${process.env.OUT}/${n}.png` : `test-results/${n}.png`;

/** Realtime simulado: une a los equipos al canal y pasa los mensajes de uno a los otros (como el servidor real). */
function liveServer() {
  const joined: { ws: WebSocketRoute; topic: string; token: string }[] = [];
  const sent: any[] = [];
  return {
    sent,
    async attach(context: BrowserContext) {
      await context.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
        ws.onMessage((raw) => {
          const m = JSON.parse(String(raw));
          if (m.event === 'heartbeat') return ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', ref: m.ref, payload: { status: 'ok', response: {} } }));
          if (m.event === 'phx_join') {
            const allowed = m.topic === `realtime:bar:${SHIFT}` && m.payload?.config?.private === true && !!m.payload?.access_token;
            if (allowed) joined.push({ ws, topic: m.topic, token: m.payload.access_token });
            return ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', ref: m.ref, payload: { status: allowed ? 'ok' : 'error', response: {} } }));
          }
          if (m.event === 'broadcast') {
            sent.push(m.payload);
            for (const j of joined) if (j.ws !== ws && j.topic === m.topic) j.ws.send(JSON.stringify({ topic: m.topic, event: 'broadcast', payload: m.payload }));
          }
        });
      });
    },
  };
}

/** Cámara simulada: lo que se pone en window.__scan lo "lee" el escáner. */
async function fakeCamera(page: Page) {
  await page.addInitScript(() => {
    (window as any).BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { const v = (window as any).__scan; (window as any).__scan = null; return v ? [{ rawValue: v }] : []; } };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => { const c = document.createElement('canvas'); c.width = 8; c.height = 8; const g = c.getContext('2d')!; setInterval(() => { g.fillStyle = `#${Math.floor(Math.random() * 999)}`; g.fillRect(0, 0, 8, 8); }, 50); return (c as any).captureStream(20); } } });
  });
}

async function server(page: Page, caja: boolean) {
  const log: { fn: string; body: any }[] = [];
  const track = (fn: string, h: (b: any) => unknown) => page.route(new RegExp(`rpc/${fn}$`), (r) => { const b = JSON.parse(r.request().postData() || '{}'); log.push({ fn, body: b }); return r.fulfill(ok(h(b))); });
  await page.route(/rest\/v1\/bar_products/, (r) => r.fulfill(ok([
    { id: 'p1', event_id: EVENT, name: 'Fernet Branca', category: 'aperitivos', price: 10000, active: true, updated_at: new Date().toISOString() },
    { id: 'p2', event_id: EVENT, name: 'Cerveza', category: 'cervezas', price: 5000, active: true, updated_at: new Date().toISOString() },
  ])));
  await track('bar_me', () => ({ encargado: false, caja: caja ? { id: SHIFT, station: 'Barra 1', opening_float: 0, opened_at: new Date().toISOString(), ventas: 0, retiros: [] } : null, pedidos: [], por_resolver: 0 }));
  await track('bar_lookup_v2', () => ({ ok: true, ticket_id: 't1', name: 'Lucía Fernández', type: 'ENTRADA GENERAL', seat_role: null, wallet_id: 'w1', balance: 10000, initial: 10000, perks: [], dni: '40123456' }));
  await track('bar_charge_v2', () => ({ sale_id: 's1', total: 15000, discount: 0, from_wallet: 10000, extra: 5000, balance: 0 }));
  return log;
}

test('un celular escanea y la compu de la caja lo ve al instante; al cobrar, el celular se entera', async ({ browser }) => {
  const live = liveServer();
  const pcCtx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await live.attach(pcCtx); await live.attach(phoneCtx);
  await login(pcCtx, 'owner'); await login(phoneCtx, 'owner');
  const pc = await pcCtx.newPage(); const phone = await phoneCtx.newPage();
  await install(pc, { persona: 'owner', latency: 0 }); await install(phone, { persona: 'owner', latency: 0 });
  const pcLog = await server(pc, true); const phoneLog = await server(phone, false);
  await fakeCamera(phone);

  // La caja ya está abierta en la compu.
  await pc.goto('/staff/barra');
  await expect(pc.getByRole('button', { name: /^Fernet Branca/ })).toBeVisible();
  await pc.locator('summary[aria-label="Menú"]').click();
  await pc.getByRole('button', { name: 'Conectar un celular' }).click();
  await expect(pc.getByRole('img', { name: /Código para conectar un celular/ })).toBeVisible();
  await pc.screenshot({ path: shot('barra-vivo-qr') });
  await pc.keyboard.press('Escape');

  // El celular (sin caja propia) se conecta escaneando el código de la caja.
  await phone.goto('/staff/barra');
  await phone.getByRole('button', { name: 'Usar como escáner de una caja' }).click();
  await phone.evaluate((id) => { (window as any).__scan = `MCBAR:${id}`; }, SHIFT);
  await expect(phone.getByRole('heading', { name: 'Escáner de Barra 1' })).toBeVisible();
  await expect(phone.getByText('Conectado a la caja')).toBeVisible();
  await expect(pc.getByText('En vivo con 1 celular')).toBeVisible();

  // La caja carga productos: el celular los ve.
  await pc.getByRole('button', { name: /^Fernet Branca/ }).click();
  await pc.getByRole('button', { name: /^Cerveza/ }).click();
  await expect(phone.getByText('Total')).toBeVisible();
  await expect(phone.getByText('$15.000').last()).toBeVisible();

  // El celular escanea al cliente: aparece en la caja con su saldo.
  await phone.getByRole('button', { name: 'Escanear QR del cliente' }).click();
  await phone.evaluate(() => { (window as any).__scan = 'MC1.11111111-2222-3333-4444-555555555555.123.abcdefabcdef'; });
  await expect(pc.getByText('Lucía Fernández')).toBeVisible();
  await expect(pc.getByText(/saldo \$10\.000/).first()).toBeVisible();
  expect(phoneLog.some((l) => l.fn === 'bar_lookup_v2')).toBe(true);
  await phone.screenshot({ path: shot('barra-vivo-celular') });
  await pc.screenshot({ path: shot('barra-vivo-caja') });

  // La caja cobra lo que falta: el celular se entera y el pedido queda vacío en los dos.
  await pc.getByRole('button', { name: 'Efectivo', exact: true }).click();
  await expect.poll(() => pcLog.find((l) => l.fn === 'bar_charge_v2')?.body).toMatchObject({ p_wallet: 'w1', p_method: 'efectivo' });
  await expect(phone.getByText(/^Cobrado/)).toBeVisible();
  await expect(phone.getByText('Sin cliente escaneado.')).toBeVisible();
  expect(live.sent.some((p) => p.event === 'done')).toBe(true);

  // Escáner fijo: la cámara queda abierta y lee sola, sin tocar "Escanear".
  await phone.getByRole('switch', { name: 'Escáner fijo' }).click();
  await expect(phone.getByRole('button', { name: 'Escanear QR del cliente' })).toHaveCount(0);
  await expect(phone.getByText('Apuntá al QR del cliente: se lee solo.')).toBeVisible();
  await phone.evaluate(() => { (window as any).__scan = 'MC1.11111111-2222-3333-4444-555555555555.124.abcdefabcdef'; });
  await expect(phone.getByText(/Lucía Fernández: enviado a/)).toBeVisible();
  await expect(pc.getByText('Lucía Fernández')).toBeVisible();
  await phone.screenshot({ path: shot('barra-vivo-fijo') });
  // Se recuerda en este celular.
  await phone.reload();
  expect(await phone.evaluate(() => localStorage.getItem('mc-bar-escaner-fijo'))).toBe('1');
  await pcCtx.close(); await phoneCtx.close();
});

test('dos pantallas de la misma caja comparten el pedido sin código', async ({ browser }) => {
  const live = liveServer();
  const a = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const b = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await live.attach(a); await live.attach(b);
  await login(a, 'owner'); await login(b, 'owner');
  const pa = await a.newPage(); const pb = await b.newPage();
  await install(pa, { persona: 'owner', latency: 0 }); await install(pb, { persona: 'owner', latency: 0 });
  await server(pa, true); await server(pb, true);
  await pa.goto('/staff/barra'); await pb.goto('/staff/barra');
  await expect(pa.getByText('En vivo con otra pantalla')).toBeVisible();
  await pb.getByRole('button', { name: /^Cerveza/ }).click();
  await expect(pa.getByRole('button', { name: /Cerveza, \$5\.000, 1 en el pedido/ })).toBeVisible();
  await pa.getByRole('button', { name: 'Vaciar pedido' }).click();
  await expect(pb.getByRole('button', { name: /^Cerveza, \$5\.000$/ })).toBeVisible();
  await a.close(); await b.close();
});

test('el código de una caja no se usa como QR de cliente', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await server(page, true); await fakeCamera(page);
  await page.goto('/staff/barra');
  await page.getByRole('button', { name: 'QR del cliente' }).click();
  await page.evaluate((id) => { (window as any).__scan = `MCBAR:${id}`; }, SHIFT);
  await expect(page.getByText('Ese código es para conectar otro celular a una caja. Acá escaneá el QR del cliente.')).toBeVisible();
});
