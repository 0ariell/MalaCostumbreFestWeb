/**
 * respaldo-archivo (plan de escalado F2.8): copia fuera de la base del respaldo diario.
 * La llama la base después de respaldar (private.backup_daily, 06:00 de Argentina) con su clave propia de 64 caracteres.
 *  1. Lee los respaldos del día (uno por fecha real) con funciones que solo puede usar service_role.
 *  2. Guarda cada uno como archivo en el almacenamiento privado "respaldos": <fecha>/<AAAA-MM-DD>.json.
 *  3. Borra los archivos de más de 30 días.
 *  4. Anota el resultado en la base (backup_state.last_ok_at / last_result).
 * El almacenamiento "respaldos" no tiene políticas: nadie entra desde la web, solo service_role.
 */
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BUCKET = 'respaldos';
const KEEP_DAYS = 30;
const headers = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

async function rpc(name: string, body: Record<string, unknown> = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (bearer.length !== 64) return json({ error: 'Sin permiso.' }, 401);
  try {
    if (await rpc('backup_worker_authorize', { p_token: bearer }) !== true) return json({ error: 'Sin permiso.' }, 401);
  } catch { return json({ error: 'No se pudo verificar.' }, 500); }

  const saved: string[] = [];
  const problems: string[] = [];
  let removed = 0;
  try {
    const list = await rpc('backup_worker_list') as { event_id: string; slot: number; taken_at: string }[];
    for (const b of list) {
      const day = new Date(b.taken_at).toISOString().slice(0, 10);
      const path = `${b.event_id}/${day}.json`;
      try {
        const data = await rpc('backup_worker_data', { p_event: b.event_id, p_slot: b.slot });
        const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
          method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', 'x-upsert': 'true' },
          body: JSON.stringify(data), signal: AbortSignal.timeout(60000),
        });
        if (up.ok) saved.push(path); else problems.push(`${path}: ${up.status}`);
      } catch (e) { problems.push(`${path}: ${(e as Error).message}`); }

    }
  } catch (e) { problems.push((e as Error).message); }

  // Retención: en TODAS las carpetas (también de fechas que ya no se respaldan) se borran los archivos de más de KEEP_DAYS días.
  const list = async (prefix: string) => {
    const ls = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000, offset: 0 }), signal: AbortSignal.timeout(30000),
    });
    return ls.ok ? await ls.json() as { name: string }[] : [];
  };
  try {
    const limit = Date.now() - KEEP_DAYS * 864e5;
    const folders = (await list('')).map((f) => f.name).filter((n) => /^[0-9a-f-]{36}$/.test(n));
    for (const folder of folders) {
      const old = (await list(folder)).map((f) => f.name)
        .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n) && Date.parse(n.slice(0, 10)) < limit).map((n) => `${folder}/${n}`);
      if (!old.length) continue;
      const del = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: old }),
      });
      if (del.ok) removed += old.length; else problems.push(`borrar viejos: ${del.status}`);
    }
  } catch (e) { problems.push(`limpieza: ${(e as Error).message}`); }

  const ok = problems.length === 0 && saved.length > 0;
  const result = `${saved.length} guardados, ${removed} viejos borrados${problems.length ? `; problemas: ${problems.join(' | ')}` : ''}`;
  await rpc('backup_worker_done', { p_ok: ok, p_result: result }).catch(() => null);
  console.log('respaldo-archivo', result);
  return json({ ok, saved, removed, problems }, ok ? 200 : 500);
});
