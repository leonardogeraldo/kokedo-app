/* Kokedō — Service Worker (PWA)
   Estratégia:
   - Navegações/HTML do próprio domínio: stale-while-revalidate
   - manifest e ícone: cache-first
   - Outros domínios (CDN Tailwind, Wikimedia, fontes): não intercepta, deixa passar
*/
const CACHE_NAME = 'kokedo-v2';
const CORE_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CORE_ASSETS.map(async (url) => {
      try { await cache.add(url); } catch (e) { /* asset opcional: segue sem ele */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  // Não intercepta outros domínios (CDN Tailwind, Wikimedia, Google Fonts etc.)
  if (url.origin !== self.location.origin) return;

  const isNavigation = req.mode === 'navigate';
  const isHTML = isNavigation || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  const isCoreAsset = url.pathname.endsWith('manifest.webmanifest') || url.pathname.endsWith('icon.svg');

  if (isCoreAsset) {
    // Cache-first para manifest e ícone
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  if (isHTML) {
    // Stale-while-revalidate para navegações/HTML do próprio domínio
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = (await cache.match(req)) || (await cache.match('./index.html'));
      const network = fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      const res = await network;
      return res || Response.error();
    })());
    return;
  }

  // Demais arquivos do próprio domínio: stale-while-revalidate genérico
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    const res = await network;
    return res || Response.error();
  })());
});
