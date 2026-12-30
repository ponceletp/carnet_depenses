/*
 * sw.js : le « service worker » (petit programme que le navigateur garde pour l'application).
 *
 * Son rôle : garder une copie des fichiers de l'application sur l'appareil pour qu'elle s'ouvre SANS connexion.
 *  - À l'installation : il met en réserve tous les fichiers de la liste ci-dessous.
 *  - Ensuite, pour chaque fichier de l'application : il essaie d'abord le réseau (donc vous avez toujours la dernière
 *    version quand vous êtes en ligne, et la réserve est rafraîchie), et sinon il sert la copie gardée.
 *  - Il ne touche JAMAIS aux échanges avec la synchronisation (Supabase) ni à vos données : celles-ci restent dans le navigateur.
 *
 * Si vous ajoutez un fichier à l'application (un script, une image…), ajoutez-le aussi à la liste ASSETS :
 * « npm test » vous préviendra si la liste et index.html ne correspondent plus.
 */
var CACHE = 'carnet-v8';
var ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'css/style.css',
  'css/themes.css',
  'js/util.js',
  'js/model/storage.js',
  'js/model/ledger.js',
  'js/model/loan.js',
  'js/model/simulation.js',
  'js/model/invest.js',
  'js/model/portfolio.js',
  'js/model/tracking.js',
  'js/model/holdings.js',
  'js/model/recurring.js',
  'js/model/budgets.js',
  'js/model/goals.js',
  'js/model/dashboard.js',
  'js/model/accountreport.js',
  'js/model/csvimport.js',
  'js/model/backup.js',
  'js/model/vault.js',
  'js/model/cloud.js',
  'js/model/sync.js',
  'js/view/dom.js',
  'js/view/charts.js',
  'js/view/budget-view.js',
  'js/view/recurring-view.js',
  'js/view/dashboard-view.js',
  'js/view/goals-view.js',
  'js/view/account-view.js',
  'js/view/import-view.js',
  'js/view/simulation-view.js',
  'js/view/invest-view.js',
  'js/view/tracking-view.js',
  'js/view/sync-view.js',
  'js/view/gate-view.js',
  'js/view/tabs-view.js',
  'js/controller/budget-controller.js',
  'js/controller/recurring-controller.js',
  'js/controller/dashboard-controller.js',
  'js/controller/goals-controller.js',
  'js/controller/account-controller.js',
  'js/controller/import-controller.js',
  'js/controller/simulation-controller.js',
  'js/controller/invest-controller.js',
  'js/controller/tracking-controller.js',
  'js/controller/sync-controller.js',
  'js/controller/gate-controller.js',
  'js/pwa.js',
  'js/model/appearance.js',
  'js/model/receipts.js',
  'js/model/search.js',
  'js/model/reminder.js',
  'js/view/appearance-view.js',
  'js/controller/appearance-controller.js',
  'js/main.js'
];
var FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var own = url.origin === self.location.origin;
  if (!own && FONT_HOSTS.indexOf(url.hostname) < 0) return;     // tout le reste (dont la synchronisation) passe directement

  if (!own) {
    /* Polices : la copie gardée d'abord (elles ne changent pas), mise à jour en arrière-plan. */
    ev.respondWith(caches.open(CACHE).then(function (cache) {
      return cache.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(function () { return hit; });
        return hit || net;
      });
    }));
    return;
  }
  /* Fichiers de l'application : réseau d'abord, copie gardée si pas de connexion. */
  ev.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error());
    });
  }));
});
