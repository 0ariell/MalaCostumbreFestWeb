/*
 * Avisos al celular de los dueños (panel). Solo muestra las notificaciones y abre el panel al tocarlas:
 * no guarda nada ni intercepta pedidos (no hay manejador de fetch).
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: 'Mala Costumbre', body: e.data ? e.data.text() : '' }; }
  const title = data.title || 'Mala Costumbre';
  e.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    // Imagen grande al desplegar (la portada de la fecha o el flyer de la marca), ícono de la app y estrella blanca arriba.
    image: data.image || '/brand/mala-costumbre-ttf-board.jpg',
    icon: '/staff/icons/app-192.png',
    badge: '/staff/icons/badge-96.png',
    vibrate: [180, 80, 180],
    timestamp: Date.now(),
    actions: [{ action: 'ver', title: 'Ver ventas' }],
    data: { url: data.url || '/panel' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/panel', self.location.origin).href;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of open) {
      if (c.url.startsWith(self.location.origin + '/panel') && 'focus' in c) { await c.focus(); if ('navigate' in c) await c.navigate(url).catch(() => null); return; }
    }
    await self.clients.openWindow(url);
  })());
});
