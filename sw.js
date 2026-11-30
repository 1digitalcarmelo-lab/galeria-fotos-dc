// Instalación del panel DC. No guarda páginas, fotos, pedidos ni respuestas de Auth.
const CACHE = 'galeria-dc-install-v1';
const INSTALL_ASSETS = [
  '/manifest.webmanifest', '/icons/icon-192.png',
  '/icons/icon-512.png', '/icons/icon-maskable-512.png',
];
const offline = () => new Response(`<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#090a28">
<title>Galería DC · Sin conexión</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#090a28;color:#fff;font:18px/1.6 system-ui}main{max-width:34rem;padding:2rem}h1{color:#f2d188;font:36px Georgia,serif}a{display:inline-block;padding:12px 18px;border-radius:12px;background:#f2d188;color:#090a28;text-decoration:none;font-weight:700}</style>
<main><h1>Conectate para abrir la galería</h1><p>Galería DC está instalada. Necesitás internet para ingresar a tu cuenta y cargar las fotos y los pedidos.</p><a href="/">Volver a intentar</a></main></html>`, {
  status: 503,
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
});
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(INSTALL_ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('galeria-dc-install-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-store' }).catch(offline));
    return;
  }
  // Lista cerrada y sin parámetros. La API, el HTML y las imágenes de familias no entran al caché.
  if (!url.search && !request.headers.has('Authorization') && INSTALL_ASSETS.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(request)) || offline()));
  }
});
