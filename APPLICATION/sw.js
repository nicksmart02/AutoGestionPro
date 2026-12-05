/* AutoGarage Pro — Service Worker : fonctionnement hors connexion */
const VERSION = 'agp-v4.0.0';
const CORE = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/config.js', './js/icons.js', './js/utils.js', './js/backend-local.js', './js/backend-cloud.js', './js/store.js', './js/app.js',
  './js/pages/dashboard.js', './js/pages/vehicles.js', './js/pages/billing.js', './js/pages/fleet.js', './js/pages/expenses.js',
  './js/pages/reports.js', './js/pages/activity.js', './js/pages/admin.js',
  './vendor/supabase.js', './vendor/xlsx.full.min.js',
  './icons/logo.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/favicon-32.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Ne jamais mettre en cache l'API Supabase ni les analytics
  if (url.hostname.endsWith('supabase.co') || url.pathname.startsWith('/_vercel/')) return;

  // Pages : réseau d'abord, cache en secours (toujours la dernière version si en ligne)
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)); return res; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  // Polices Google : cache d'abord
  if (url.hostname.includes('fonts.g')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })));
    return;
  }
  // Fichiers de l'application : cache puis mise à jour en arrière-plan
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => { if (res && res.status === 200) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
