import { test, expect, type Page, type Route } from '@playwright/test';
import { install, login, USERS } from './mock';
import { EVENT_ID } from './fixtures/ids';

/** La cola de la puerta guardada en el celular (IndexedDB desde F7.1). */
async function stored(page: Page, key: string): Promise<string | null> {
  return page.evaluate((k) => new Promise<string | null>((resolve, reject) => {
    const r = indexedDB.open('mc-staff', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const g = r.result.transaction('kv', 'readonly').objectStore('kv').get(k);
      g.onsuccess = () => { r.result.close(); resolve((g.result as string | undefined) ?? null); };
      g.onerror = () => reject(g.error);
    };
  }), key);
}
const doorKey = `mc-door-v1:${EVENT_ID}:${USERS.owner.id}`;
const doorQueue = async (page: Page) => (JSON.parse((await stored(page, doorKey)) || '{"queue":[]}').queue as { ticket_id: string }[]);

const K = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const T1 = 'dddddddd-0000-0000-0000-000000000001';
const T2 = 'dddddddd-0000-0000-0000-000000000002';
const G1 = 'eeeeeeee-0000-0000-0000-000000000001';
const G2 = 'eeeeeeee-0000-0000-0000-000000000002';
const G3 = 'eeeeeeee-0000-0000-0000-000000000003';

test('la puerta sigue funcionando sin señal y sube los ingresos al volver', async ({ page, context }) => {
  await login(context, 'owner');
  const calls: string[] = [];
  await install(page, { persona: 'owner', latency: 50 });
  await page.route(/rpc\/(door_list_v4|pass_check|pass_admit|door_sync|door_admit)/, async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    calls.push(fn);
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (fn === 'door_list_v4') return json([
      { ticket_id: T1, holder_name: 'Lucía Fernández', holder_dni: '40123456', type_name: 'General', status: 'valida', blocked: false, verify_key: K, used_at: null },
      { ticket_id: T2, holder_name: 'Sofía Pérez', holder_dni: '41222333', type_name: 'General', status: 'valida', blocked: false, verify_key: K, used_at: null },
      { ticket_id: G1, pass_id: G1, holder_name: 'Mesa Martina', holder_dni: '30111222', type_name: 'Mesa 4', status: 'valida', blocked: false, verify_key: K, used_at: null, vip: true, balance_due: 300000 },
      { ticket_id: G2, pass_id: G1, holder_name: 'Acompañante 1 de Mesa', holder_dni: '—', type_name: 'Mesa 4', status: 'valida', blocked: false, verify_key: K, used_at: null, vip: true, balance_due: 300000 },
      { ticket_id: G3, pass_id: G1, holder_name: 'Acompañante 2 de Mesa', holder_dni: '—', type_name: 'Mesa 4', status: 'valida', blocked: false, verify_key: K, used_at: null, vip: true, balance_due: 300000 },
    ]);
    if (fn === 'door_sync') return json({ ok: JSON.parse(route.request().postData() || '{}').p_items.length, conflicts: [] });
    return json({ ok: true, name: 'Lucía Fernández', dni: '40123456', manual: true });
  });

  // Vibración espiada: aprobado = una corta; rechazado = tres.
  await page.addInitScript(() => { (window as any).__vib = []; Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p: unknown) => { (window as any).__vib.push(p); return true; } }); });
  await page.goto('/staff/puerta');
  await expect(page.getByText('Lista con 5 entradas')).toBeVisible();

  await page.getByRole('button', { name: 'Imprimir lista' }).click();
  const printed = await page.locator('iframe[srcdoc]').getAttribute('srcdoc');
  expect(printed).toContain('Lucía Fernández');
  expect(printed).toContain('41222333');

  await page.fill('#door-q', '40123');
  await page.getByRole('button', { name: 'Dar ingreso' }).click();
  await expect(page.getByText('PASA', { exact: true })).toBeVisible();
  expect(calls).toContain('door_admit');
  expect(await page.evaluate(() => (window as any).__vib)).toEqual([80]);
  await expect(page.getByText('QR escaneados')).toBeVisible();
  await expect(page.getByText(/Pedí el DNI/)).toHaveCount(0);

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.fill('#door-q', 'Sofía');
  await page.getByRole('button', { name: 'Dar ingreso' }).click();
  await expect(page.getByText('Registrado sin señal')).toBeVisible();
  await expect(page.getByText(/1 por subir/)).toBeVisible();

  // Grupo sin señal: se busca al titular, se elige cuántos entran (2 de 3) y quedan en cola.
  await page.fill('#door-q', 'Martina');
  await page.getByRole('button', { name: /Grupo · quedan 3/ }).click();
  await expect(page.getByText('GRUPO DE 3')).toBeVisible();
  await expect(page.getByText('Faltan $300.000 para completar la mesa')).toBeVisible();
  await page.getByLabel('Cantidad que entra').selectOption('2');
  await page.getByRole('button', { name: 'Entran 2', exact: true }).click();
  await expect(page.getByText('Entran 2 · quedan 1')).toBeVisible();
  await expect(page.getByText('Faltan $300.000 para completar la mesa')).toBeVisible();
  await expect(page.getByText('VIP', { exact: true })).toBeVisible();
  await expect(page.getByText(/3 por subir/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /Ingresos \(según la lista/ })).toBeVisible();
  const queued = await doorQueue(page).then((q) => q.length);
  expect(queued).toBe(3);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => calls.filter((c) => c === 'door_sync').length).toBeGreaterThan(0);
  await expect.poll(() => doorQueue(page).then((q) => q.length)).toBe(0);
});

test('escáner solo: abre a pantalla completa con lo justo', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rpc\/door_list_v4/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  await page.goto('/staff/escaner');
  await expect(page.getByRole('heading', { name: 'Preparar escáner' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lista para trabajar sin señal' })).toBeVisible();
  await page.getByRole('button', { name: /Abrir (en pantalla completa|escáner)/ }).click();
  await expect(page.getByText(/Adentro:/)).toBeVisible();
  const exit = page.getByRole('button', { name: /Mantené para buscar por DNI/ });
  await expect(exit).toBeVisible();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/staff/escaner.webmanifest');
  await exit.focus();
  await exit.press('Enter');
  await expect(page).toHaveURL(/\/staff\/puerta$/);
});

/** Lista de la puerta con muchas entradas (DNI 50000000 + n) y door_sync que anota todo lo que se sube. */
async function bigDoor(page: Page, n: number, synced: string[]) {
  await page.route(/rpc\/(door_list_v4|pass_check|pass_admit|door_sync|door_admit)/, async (route: Route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (fn === 'door_list_v4') return json(Array.from({ length: n }, (_, i) => ({
      ticket_id: `aaaaaaaa-0000-0000-0000-${String(i).padStart(12, '0')}`, holder_name: `Persona ${i}`, holder_dni: String(50000000 + i),
      type_name: 'General', status: 'valida', blocked: false, verify_key: K, used_at: null })));
    if (fn === 'door_sync') {
      const items = JSON.parse(route.request().postData() || '{}').p_items as { ticket_id: string }[];
      synced.push(...items.map((x) => x.ticket_id));
      return json({ ok: items.length, conflicts: [] });
    }
    return json({ ok: true, name: 'X', manual: true });
  });
}

test('500 ingresos sin señal: quedan en el celular (IndexedDB), sobreviven a recargar y se suben todos una sola vez', async ({ page, context }) => {
  test.setTimeout(240_000);
  const N = 500;
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const synced: string[] = [];
  await bigDoor(page, N, synced);
  await page.goto('/staff/puerta');
  await expect(page.getByText(`Lista con ${N} entradas`)).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  for (let i = 0; i < N; i++) {
    await page.fill('#door-q', String(50000000 + i));
    await page.getByRole('button', { name: 'Dar ingreso' }).click();
    await expect(page.locator('#door-q')).toHaveValue(''); // el ingreso quedó grabado y la puerta está lista para el próximo
    if ((i + 1) % 50 === 0) await expect(page.getByText(`${i + 1} por subir`)).toBeVisible();
  }
  await expect(page.getByText(`${N} por subir`)).toBeVisible();
  // Buscada de nuevo sin señal: ya entró, no se le puede volver a dar ingreso.
  await page.fill('#door-q', '50000007');
  await expect(page.getByText('Persona 7')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dar ingreso' })).toHaveCount(0);
  await expect.poll(async () => (await doorQueue(page)).length).toBe(N);
  // Nada de esto quedó en localStorage (ahí el tope es de ~5 MB).
  expect(await page.evaluate((k) => localStorage.getItem(k), doorKey)).toBeNull();

  await page.reload();
  await expect(page.getByText(`${N} por subir`)).toBeVisible();

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await doorQueue(page)).length, { timeout: 30_000 }).toBe(0);
  expect(synced).toHaveLength(N);
  expect(new Set(synced).size).toBe(N);
});

test('lo que el celular tenía guardado en localStorage pasa solo a IndexedDB y se sube', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const synced: string[] = [];
  await bigDoor(page, 3, synced);
  const at = '2026-11-15T03:00:00.000Z';
  const old = { eventId: EVENT_ID, userId: USERS.owner.id, savedAt: Date.now(), entries: [], conflicts: [], device: 'cel-viejo', gate: 'Puerta vieja',
    queue: [{ ticket_id: 'aaaaaaaa-0000-0000-0000-000000000000', at, gate: 'Puerta vieja' }, { ticket_id: 'aaaaaaaa-0000-0000-0000-000000000001', at, gate: 'Puerta vieja' }] };
  // Como lo dejó la versión anterior de la app: en localStorage, antes de abrir la puerta (una sola vez).
  await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('sembrado')) { sessionStorage.setItem('sembrado', '1'); localStorage.setItem(k, v); } }, [doorKey, JSON.stringify(old)]);
  await page.goto('/staff/puerta');
  // Se suben solas (con señal) y ninguna se pierde ni se repite; ya no queda nada en localStorage.
  await expect.poll(() => synced.length, { timeout: 30_000 }).toBe(2);
  expect(new Set(synced)).toEqual(new Set(old.queue.map((q) => q.ticket_id)));
  expect(await page.evaluate((k) => localStorage.getItem(k), doorKey)).toBeNull();
  await expect.poll(async () => (await doorQueue(page)).length).toBe(0);
});

test('sin espacio en el celular: la puerta no da por bueno el ingreso y lo avisa en rojo', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const synced: string[] = [];
  await bigDoor(page, 3, synced);
  await page.goto('/staff/puerta');
  await expect(page.getByText('Lista con 3 entradas')).toBeVisible();
  // El celular se llena: IndexedDB y localStorage rechazan todo lo de la puerta.
  await page.evaluate(() => {
    const full = () => { throw new DOMException('lleno', 'QuotaExceededError'); };
    IDBObjectStore.prototype.put = full as never;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('mc-door-v1') || k.startsWith('mc-staff')) full(); return set.call(this, k, v); };
  });
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.fill('#door-q', '50000001');
  await page.getByRole('button', { name: 'Dar ingreso' }).click();
  await expect(page.getByText(/no pudo guardar este ingreso/)).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'El celular no tiene espacio' })).toBeVisible();
  await expect(page.getByText(/1 por subir/)).toHaveCount(0);
});

/** F7.2: firma Ed25519 como la del servidor (supabase/functions/_shared/qrsign.ts). */
async function signer() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const b64url = (b: ArrayBuffer) => Buffer.from(b).toString('base64url');
  const pub = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
  const sign = async (id: string, gen: string) => `MC2.${id}.${gen}.${b64url(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(`MC2.${id}.${gen}`)))}`;
  return { pub, sign };
}

test('QR firmado sin señal: el bueno pasa, uno inventado o de otra generación no, y el viejo no en "solo nuevos"', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const real = await signer();
  const fake = await signer();
  const GEN = '0a1b2c3d';
  let mode = 'ambos';
  await page.route(/rpc\/(door_list_v4|door_qr_config)/, async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (fn === 'door_qr_config') return json({ mode, public_key: real.pub });
    return json([T1, T2].map((id, i) => ({ ticket_id: id, holder_name: i ? 'Sofía Pérez' : 'Lucía Fernández', holder_dni: i ? '41222333' : '40123456',
      type_name: 'General', status: 'valida', blocked: false, verify_key: mode === 'solo' ? null : K, qr_gen: GEN, used_at: null })));
  });
  await page.addInitScript(() => {
    (window as any).BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { const v = (window as any).__scan; (window as any).__scan = null; return v ? [{ rawValue: v }] : []; } };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => { const c = document.createElement('canvas'); c.width = 8; c.height = 8; const g = c.getContext('2d')!; setInterval(() => { g.fillStyle = `#${Math.floor(Math.random() * 999)}`; g.fillRect(0, 0, 8, 8); }, 50); return (c as any).captureStream(20); } } });
  });
  await page.goto('/staff/puerta');
  await expect(page.getByText('Lista con 2 entradas')).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  const scan = async (token: string) => {
    const cam = page.getByRole('button', { name: 'Escanear con la cámara' });
    if (await cam.isVisible()) await cam.click();
    await page.evaluate((t) => { (window as any).__scan = t; }, token);
  };

  await scan(await fake.sign(T2, GEN));
  await expect(page.getByText(/No pasó: QR no válido/)).toHaveCount(1);
  await scan(await real.sign(T2, 'ffffffff'));
  await expect(page.getByText(/No pasó: QR no válido/)).toHaveCount(2);
  await scan(await real.sign(T1, GEN));
  await expect(page.getByText('Registrado sin señal')).toBeVisible();
  await expect(page.getByText(/1 por subir/)).toBeVisible();

  // Fecha en "solo nuevos": con la lista nueva, el QR de siempre (MC1) ya no pasa.
  mode = 'solo';
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByRole('button', { name: /Actualizar lista/ }).click();
  await expect(page.getByText('Lista con 2 entradas')).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  const old = await (async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(K), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${T2}.S`))).toString('hex').slice(0, 12);
    return `MC1.${T2}.S.${sig}`;
  })();
  await scan(old);
  await expect(page.getByText(/^QR viejo: esta fecha acepta solo el QR nuevo/)).toBeVisible();
});
