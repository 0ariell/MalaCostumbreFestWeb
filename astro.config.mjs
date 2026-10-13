// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// Sitio 100% estático (ver docs/arquitectura.md §2): se publica en Cloudflare Pages
// y la lógica dinámica vive en Supabase (RLS + RPC + Edge Functions).
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL ?? 'https://malacostumbre.pages.dev',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
});
