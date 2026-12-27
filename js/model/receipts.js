/*
 * MODÈLE · receipts.js  (photos de tickets, rattachées aux opérations)
 *
 * Une photo par opération, retrouvée grâce à l'identifiant de l'opération. Les photos restent SUR CET APPAREIL :
 * elles ne sont ni dans la sauvegarde ni dans la synchronisation (trop lourdes). La note texte, elle, est dans l'opération
 * et voyage avec elle. Le modèle ne sait pas réduire une image (c'est la vue qui le fait) : il reçoit un fichier déjà prêt.
 *
 * Il garde en mémoire la liste des opérations qui ont une photo, pour que l'écran puisse l'afficher sans attendre.
 * ready() se termine quand cette liste est chargée.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  function Receipts(store) {
    var bus = C.Util.emitter();
    var has = {};
    var loaded = store.keys().then(function (keys) {
      keys.forEach(function (k) { has[k] = true; });
    }, function () { /* indisponible : aucune photo */ });

    function ready() { return loaded; }
    function hasPhoto(id) { return !!has[id]; }
    function count() { return Object.keys(has).length; }
    function get(id) { return has[id] ? store.get(id) : Promise.resolve(null); }

    /* Enregistre (ou remplace) la photo. Rejetée si l'appareil refuse (place insuffisante). */
    function put(id, blob) {
      if (typeof id !== 'string' || !id || !blob) return Promise.reject(new Error('invalid'));
      return loaded.then(function () { return store.put(id, blob); }).then(function () { has[id] = true; bus.emit(); });
    }
    function remove(id) {
      return loaded.then(function () { return store.remove(id); }).then(function () {
        if (has[id]) { delete has[id]; bus.emit(); }
      });
    }
    /* Efface les photos dont l'opération n'existe plus (validIds : identifiants des opérations qui existent). */
    function purge(validIds) {
      var ok = {}; validIds.forEach(function (i) { ok[i] = true; });
      return loaded.then(function () {
        var orphans = Object.keys(has).filter(function (k) { return !ok[k]; });
        return Promise.all(orphans.map(function (k) { return store.remove(k).then(function () { delete has[k]; }); }))
          .then(function () { if (orphans.length) bus.emit(); return orphans.length; });
      });
    }

    return { ready: ready, has: hasPhoto, count: count, get: get, put: put, remove: remove, purge: purge, onChange: bus.on };
  }

  C.Receipts = Receipts;
})(typeof window !== 'undefined' ? window : globalThis);
