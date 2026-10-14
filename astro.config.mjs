// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// Sitio 100% estático (ver docs/arquitectura.md §2): se publica en Cloudflare Pages
// y la lógica dinámica vive en Supabase (RLS + RPC + Edge Functions).
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL ?? 'https://malacostumbrefestweb.arlmp135.workers.dev',
  output: 'static',
  trailingSlash: 'ignore',
  // Páginas como archivo (login.html → /login): los links sin "/" final ya no pasan por una
  // redirección de ~0,6 s en 4G (plan 13 · A.8.2).
  build: { format: 'file' },
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
});
