import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Sin base en las pruebas: una fecha de arranque fija (en la web la decide la base, principal_event).
  test: { include: ['src/**/*.test.ts'], environment: 'node', env: { PUBLIC_EVENT_ID: 'e0000000-0000-4000-8000-000000000001' } },
});
