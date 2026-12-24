// Service worker de LENOIR: guarda la "cáscara" de la app para que abra rápido
// e instalable. Los datos siempre vienen en vivo de Supabase (nunca se guardan aquí).
const CACHE = 'lenoir-v106';
const SHELL = ['./', './index.html', './config.js', './app.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase y CDNs: siempre a la red
  // Red primero (para recibir siempre la última versión); si no hay red, la copia guardada.
  // cache:'no-cache' = siempre pregunta al servidor si hay versión nueva (no usa la copia vieja del navegador)
  e.respondWith(fetch(u.href, {cache:'no-cache'}).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request).then(m => m || caches.match('./index.html'))));
});
