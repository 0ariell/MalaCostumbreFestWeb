/** Public project identifiers. Environment variables can override these defaults. */
export const supabaseUrl = (import.meta.env.PUBLIC_SUPABASE_URL || 'https://tdjcdjnonufvieicazxz.supabase.co').replace(/\/$/, '');
export const supabaseKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || import.meta.env.PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_BZloWSGlhXLHfDc0_9tCLQ_D9qyAvB3';
/** Evento provisionado; los permisos y consultas quedan limitados a él. */
export const activeEventId = import.meta.env.PUBLIC_EVENT_ID || 'd7138412-78d0-4091-831a-7864c674dc00';
