/*
 * pwa.js : rend l'application installable et utilisable hors connexion.
 * Ce n'est ni un modèle, ni une vue, ni un contrôleur : il ne manipule AUCUNE donnée. Il fait seulement deux choses :
 *   1. enregistrer le service worker (sw.js) quand la page est servie en https (ou en local) ;
 *   2. afficher le bouton « Installer l'application » quand le navigateur propose l'installation.
 */
(function () {
  var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!secure || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () { /* sans service worker, l'application marche quand même en ligne */ });
  });

  var deferred = null;
  var box = document.getElementById('install-box');
  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    deferred = ev;
    if (box) box.hidden = false;
  });
  var btn = document.getElementById('install-btn');
  if (btn) btn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.then(function () { deferred = null; if (box) box.hidden = true; });
  });
  window.addEventListener('appinstalled', function () { if (box) box.hidden = true; });
})();
