/*
 * Modo sin señal de las apps de la noche (plan 13 · C.3). Solo controla /staff/ (puerta y barra):
 * nunca la web pública. Guarda la pantalla y sus archivos para que abra aunque no haya internet.
 *  - Páginas: primero la red; sin red, la última copia guardada.
 *  - Archivos de la web (/_astro, /brand): de la copia, y se actualizan en segundo plano.
 *  - Supabase: nunca se guarda (los datos los maneja la app, con su propia lista y cola).
 * Interruptor de apagado: si existe /staff/sw-off.txt, se desinstala solo y borra lo guardado.
 */
const CACHE = 'mc-staff-v1';
const PAGES = ['/staff/puerta/', '/staff/barra/'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PAGES)).catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
    await killSwitch();
  })());
});

async function killSwitch() {
  try {
    const r = await fetch('/staff/sw-off.txt', { cache: 'no-store' });
    if (r.ok) {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      return true;
    }
  } catch { /* sin señal: sigue */ }
  return false;
}

const pageKey = (url) => { const u = new URL(url); return u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`; };

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Solo archivos de la propia web (las fuentes externas las guarda el navegador por su cuenta).
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res.ok) await cache.put(pageKey(req.url), res.clone());
        return res;
      } catch {
        return (await cache.match(pageKey(req.url))) || (await cache.match('/staff/puerta/')) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/brand/')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      const fresh = fetch(req).then((res) => { if (res.ok) void cache.put(req, res.clone()); return res; }).catch(() => undefined);
      return hit || (await fresh) || Response.error();
    })());
  }
});
