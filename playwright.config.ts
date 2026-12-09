import { defineConfig, devices } from '@playwright/test';
import { EVENT_ID } from './e2e/fixtures/ids';

/**
 * Pruebas de punta a punta (plan 13 · B.10).
 * Corren contra el build real (`astro preview`) con Supabase simulado (e2e/mock.cjs):
 * no tocan la base ni Mercado Pago. `npm run e2e` (hace falta `npm run build` antes).
 */
export default defineConfig({
  testDir: 'e2e',
  // El recorrido de capturas (e2e/tour) no es una prueba: corre solo con TOUR=1 (ver CLAUDE.md).
  testIgnore: process.env.TOUR ? [] : ['**/tour/**'],
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL,
    baseURL: 'http://localhost:4399',
    ...devices['Pixel 7'],
    trace: 'retain-on-failure',
    // Cada navegador de prueba ya conoce la fecha principal (en la web se la dice la base: principal_event).
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4399', localStorage: [{ name: 'mc-principal', value: EVENT_ID }] }] },
  },
  webServer: {
    command: 'npx astro preview --port 4399',
    url: 'http://localhost:4399',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
