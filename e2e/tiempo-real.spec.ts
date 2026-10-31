import { expect, test, type WebSocketRoute } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';
import { scanSummary } from './fixtures/insights';

const cors = { 'access-control-allow-origin': '*' };
const EVENT = 'd7138412-78d0-4091-831a-7864c674dc00';

test('el panel recibe los cambios al instante: un QR leído aparece sin esperar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  let calls = 0;
  await page.route(/rpc\/qr_scans_overview$/, (r) => { calls++; return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ filas: [], totales: { total: 0, validos: 0, invalidos: 0, puerta: 0, barra: 0, sin_senal: 0, manual: 0, filas: 0, motivos: {} } }) }); });
  await page.route(/rpc\/qr_scans_summary$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(scanSummary({})) }));

  // Realtime simulado: deja entrar al canal de cambios de la fiesta (privado y con sesión).
  const sockets: { ws: WebSocketRoute; topic: string }[] = [];
  let joins: any[] = [];
  await context.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.event === 'heartbeat') return ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', ref: m.ref, payload: { status: 'ok', response: {} } }));
      if (m.event === 'phx_join') {
        joins.push(m);
        const ok = m.topic === `realtime:cambios:${EVENT}` && m.payload?.config?.private === true && !!m.payload?.access_token;
        if (ok) sockets.push({ ws, topic: m.topic });
        return ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', ref: m.ref, payload: { status: ok ? 'ok' : 'error', response: ok ? {} : { reason: 'Unauthorized' } } }));
      }
    });
  });
  const push = (t: string) => { for (const s of sockets) s.ws.send(JSON.stringify({ topic: s.topic, event: 'broadcast', payload: { type: 'broadcast', event: 'cambio', payload: { t } } })); };

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/escaneos');
  await expect(page.getByRole('heading', { name: 'Escaneos de QR' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'En vivo' })).toBeVisible();
  expect(joins.some((j) => j.topic === `realtime:cambios:${EVENT}`)).toBe(true);
  await expect.poll(() => calls).toBeGreaterThan(0);
  const before = calls;

  // Un cambio de otra cosa no recarga esta pantalla; un QR leído sí, al instante.
  push('coupons');
  await page.waitForTimeout(600);
  expect(calls).toBe(before);
  push('qr_scans');
  await expect.poll(() => calls, { timeout: 2000 }).toBe(before + 1);

  // Varios avisos juntos (una venta toca varias tablas) se resuelven en un solo refresco.
  push('qr_scans'); push('tickets'); push('checkins');
  await expect.poll(() => calls, { timeout: 2000 }).toBe(before + 2);
  await page.waitForTimeout(600);
  expect(calls).toBe(before + 2);
});

test('si el canal no deja entrar, el panel sigue andando sin el cartel de En vivo', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await context.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.event === 'phx_join') ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', ref: m.ref, payload: { status: 'error', response: { reason: 'Unauthorized: You do not have permissions' } } }));
    });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText('En vivo')).toHaveCount(0);
});
