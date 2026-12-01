// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// Sitio 100% estático (ver docs/arquitectura/README.md): se publica en Cloudflare Workers (archivos estáticos)
// y la lógica dinámica vive en Supabase (RLS + RPC + Edge Functions).
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL ?? 'https://malacostumbrefest.com.ar',
  output: 'static',
  devToolbar: { enabled: false },
  trailingSlash: 'ignore',
  // Páginas como archivo (login.html → /login): los links sin "/" final ya no pasan por una
  // redirección de ~0,6 s en 4G (plan 13 · A.8.2).
  build: { format: 'file' },
  integrations: [
    react(),
    {
      name: 'isolated-vite-cache',
      hooks: {
        // Check/build arrancan su propio Vite: no deben invalidar los módulos del dev activo.
        'astro:config:setup': ({ command, updateConfig }) => {
          updateConfig({ vite: { cacheDir: `./node_modules/.vite/${command}` } });
        },
      },
    },
  ],
  vite: { plugins: [tailwindcss()], optimizeDeps: { include: ['qrcode'] } },
});
