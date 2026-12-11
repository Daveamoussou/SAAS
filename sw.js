// Service worker : permet à l'appli de s'ouvrir sans connexion.
// Quand tu modifies un fichier, change le numéro de VERSION ci-dessous.
const VERSION = 'v4';
const CACHE = 'app-' + VERSION;
const FICHIERS = [
  './', 'index.html', 'style.css', 'config.js',
  'outils.js', 'local.js', 'donnees.js', 'stock.js', 'clientdlg.js', 'vente.js', 'clients.js', 'compte.js', 'app.js',
  'manifest.json', 'icon-192.png', 'icon-512.png'
];
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(CACHE);
    await cache.addAll(FICHIERS);
    try { await cache.add(CDN); } catch (e) { /* sera mis en cache à la première utilisation */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    const noms = await caches.keys();
    await Promise.all(noms.filter(function (n) { return n !== CACHE; }).map(function (n) { return caches.delete(n); }));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Script Supabase (CDN) : d'abord le cache
  if (req.url === CDN) {
    event.respondWith((async function () {
      const cache = await caches.open(CACHE);
      const memo = await cache.match(req);
      if (memo) return memo;
      const rep = await fetch(req);
      if (rep.ok) cache.put(req, rep.clone());
      return rep;
    })());
    return;
  }

  // Fichiers de l'appli : d'abord le réseau, sinon le cache
  if (url.origin === self.location.origin) {
    event.respondWith((async function () {
      const cache = await caches.open(CACHE);
      try {
        const rep = await fetch(req);
        if (rep.ok) cache.put(req, rep.clone());
        return rep;
      } catch (e) {
        const memo = await cache.match(req, { ignoreSearch: true });
        if (memo) return memo;
        if (req.mode === 'navigate') return cache.match('index.html');
        throw e;
      }
    })());
  }
  // Toutes les autres requêtes (API Supabase) ne passent pas par le cache
});
