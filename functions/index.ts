/**
 * Cloudflare Pages: la portada ("/") pasa por acá antes de servirse. Usa la misma lógica que worker/index.ts
 * (vista previa por fecha y pantalla de espera). Si algo falla, devuelve la página publicada tal cual.
 * Solo datos públicos (los mismos que usa la web).
 */
import worker from '../worker/index';

const DEFAULTS = {
  SUPABASE_URL: 'https://tdjcdjnonufvieicazxz.supabase.co',
  SUPABASE_KEY: 'sb_publishable_BZloWSGlhXLHfDc0_9tCLQ_D9qyAvB3',
  EVENT_ID: 'd7138412-78d0-4091-831a-7864c674dc00',
};

interface PagesContext { request: Request; env: Record<string, string | undefined>; next: () => Promise<Response> }

export const onRequestGet = async (ctx: PagesContext): Promise<Response> => {
  try {
    return await worker.fetch(ctx.request, {
      ASSETS: { fetch: () => ctx.next() },
      SUPABASE_URL: ctx.env.SUPABASE_URL || DEFAULTS.SUPABASE_URL,
      SUPABASE_KEY: ctx.env.SUPABASE_KEY || DEFAULTS.SUPABASE_KEY,
      EVENT_ID: ctx.env.EVENT_ID || DEFAULTS.EVENT_ID,
    });
  } catch {
    return ctx.next();
  }
};
