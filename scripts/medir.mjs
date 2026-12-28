#!/usr/bin/env node
// Mediciones de velocidad y peso (plan de escalado F1.6). Sin bibliotecas nuevas: usa Playwright (ya instalado).
//
// Simula un celular como Lighthouse móvil: red 4G lenta (150 ms de ida y vuelta, 1,6 Mbps de bajada, 750 kbps de subida)
// y procesador 4 veces más lento. Cada página se abre N veces sin caché y se informa la mediana.
//
// Uso:
//   node scripts/medir.mjs                                   # producción (https://malacostumbrefest.com.ar)
//   node scripts/medir.mjs --base http://localhost:4399      # el build local (`npm run build` + `npx astro preview --port 4399`)
//   node scripts/medir.mjs --runs 5 --out docs/metricas/x.md # más corridas y guardar la tabla
//   node scripts/medir.mjs --storage sesion.json             # con una sesión guardada (storageState de Playwright) para medir el panel con datos
//   node scripts/medir.mjs --pages /,/login                  # solo esas páginas
//   node scripts/medir.mjs --base http://localhost:4399 --runs 1 --budget   # falla (sale con 1) si una página pasa su peso (F4.8, CI)
//
// Qué mide por página:
//   TTFB   primer byte del HTML        FCP  primer dibujo        LCP  el elemento más grande dibujado
//   CLS    cuánto se mueve la página   Listo  hasta que aparece lo principal (selector de cada página)
//   JS / CSS  lo que bajó, comprimido con gzip (lo que viaja por la red), sumando todos los archivos de la carga
import { chromium } from 'playwright';
import { gzipSync } from 'node:zlib';
import { existsSync, writeFileSync } from 'node:fs';

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const BASE = (arg('base', 'https://malacostumbrefest.com.ar')).replace(/\/$/, '');
const RUNS = Math.max(1, Number(arg('runs', '3')));
const OUT = arg('out', '');
const STORAGE = arg('storage', '');
const BUDGET = process.argv.includes('--budget');

// Presupuesto de peso (plan de escalado F4.8 y §7), en KB comprimidos con gzip: techos para que no crezca sin querer
// (lo medido + ~5 %), no las metas del plan. Si un cambio necesita más, se sube acá con el motivo y la fecha.
// 28/12/2026: al día después de Sentry, los adicionales, la compra con código y el código anunciado (la portada ahora cuenta todo su
// código aunque la base no conteste: 136 KB). La primera visita directa a una página recargaba y contaba los estilos dos veces (40 KB).
const BUDGETS = {
  '/': { js: 143, css: 21 },
  '/login': { js: 126, css: 21 },
  '/checkout': { js: 145, css: 21 },
  '/mi-cuenta': { js: 150, css: 25 },
  '/terminos': { js: 19, css: 21 },
  '/panel': { js: 139, css: 39 },
};

// Página → lo que tiene que estar a la vista para considerarla "lista".
const ALL = {
  '/': 'main h1, main h2',
  '/login': 'form',
  '/checkout': 'main',
  '/mi-cuenta': 'main',
  '/terminos': 'main h1',
  '/panel': 'main#contenido h1, h1', // sin sesión muestra "Panel de Mala Costumbre" con el botón Ingresar
};
const PAGES = (arg('pages', '') || Object.keys(ALL).join(',')).split(',').map((p) => p.trim()).filter(Boolean);

const NET = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };

async function once(browser, path, ready) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 mc-medir',
    ...(STORAGE ? { storageState: STORAGE } : {}),
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', NET);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // LCP y CLS se juntan desde el primer momento (antes de que corra cualquier script de la página).
  await page.addInitScript(() => {
    window.__mc = { lcp: 0, cls: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__mc.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__mc.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  const bytes = { js: 0, css: 0 };
  const pending = [];
  page.on('response', (res) => {
    const type = res.request().resourceType();
    if (type !== 'script' && type !== 'stylesheet') return;
    pending.push(res.body().then((b) => { bytes[type === 'script' ? 'js' : 'css'] += gzipSync(b).length; }).catch(() => {}));
  });
  const t0 = Date.now();
  let readyMs = NaN;
  try {
    await page.goto(BASE + path, { waitUntil: 'load', timeout: 90_000 });
    await page.locator(ready).first().waitFor({ state: 'visible', timeout: 60_000 });
    readyMs = Date.now() - t0;
    await page.waitForTimeout(1500); // deja que se asiente el LCP
  } catch (e) {
    console.error(`  ${path}: ${e.message.split('\n')[0]}`);
  }
  await Promise.all(pending);
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return { ttfb: nav ? nav.responseStart : NaN, fcp: fcp ? fcp.startTime : NaN, lcp: window.__mc?.lcp || NaN, cls: window.__mc?.cls ?? NaN, url: location.pathname };
  }).catch(() => ({ ttfb: NaN, fcp: NaN, lcp: NaN, cls: NaN, url: '?' }));
  await context.close();
  return { ...m, ready: readyMs, js: bytes.js, css: bytes.css };
}

const s = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(2)} s` : '—');
const kb = (b) => `${Math.round(b / 1024)} KB`;

// En la nube de Claude el navegador ya viene instalado en otra carpeta.
const PREINSTALLED = '/opt/pw-browsers/chromium';
const browser = await chromium.launch(existsSync(PREINSTALLED) ? { executablePath: PREINSTALLED } : {});
const rows = [];
for (const path of PAGES) {
  const ready = ALL[path] ?? 'main';
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await once(browser, path, ready));
  const r = {
    path, url: runs.at(-1).url,
    ttfb: median(runs.map((x) => x.ttfb)), fcp: median(runs.map((x) => x.fcp)), lcp: median(runs.map((x) => x.lcp)),
    cls: median(runs.map((x) => x.cls)), ready: median(runs.map((x) => x.ready)), js: median(runs.map((x) => x.js)), css: median(runs.map((x) => x.css)),
  };
  rows.push(r);
  console.error(`${path} listo (${RUNS} corridas)`);
}
await browser.close();

const table = [
  `Medido: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${BASE} · celular simulado (4G lenta, CPU ×4) · mediana de ${RUNS} corridas sin caché${STORAGE ? ' · con sesión' : ''}`,
  '',
  '| Página | Terminó en | TTFB | FCP | LCP | CLS | Listo | JS (gzip) | CSS (gzip) |',
  '|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| \`${r.path}\` | \`${r.url}\` | ${s(r.ttfb)} | ${s(r.fcp)} | ${s(r.lcp)} | ${Number.isFinite(r.cls) ? r.cls.toFixed(3) : '—'} | ${s(r.ready)} | ${kb(r.js)} | ${kb(r.css)} |`),
  '',
].join('\n');
console.log(table);
if (OUT) writeFileSync(OUT, table);

if (BUDGET) {
  const over = rows.flatMap((r) => ['js', 'css'].flatMap((k) => {
    const max = BUDGETS[r.path]?.[k];
    return max != null && r[k] / 1024 > max ? [`${r.path}: ${k.toUpperCase()} ${kb(r[k])} > ${max} KB`] : [];
  }));
  const blind = rows.filter((r) => !(r.js > 0)).map((r) => `${r.path}: no se pudo medir`);
  if (over.length || blind.length) {
    console.error(`Presupuesto de peso superado (scripts/medir.mjs, BUDGETS):\n  ${[...over, ...blind].join('\n  ')}`);
    process.exit(1);
  }
  console.error('Presupuesto de peso: todas las páginas dentro del límite.');
}
