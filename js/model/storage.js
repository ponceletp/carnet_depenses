/*
 * MODÈLE · storage.js
 * Le seul endroit qui sait où les données sont conservées. Les autres fichiers du modèle
 * reçoivent un « stockage » et appellent read() / write() sans savoir ce qu'il y a derrière.
 * Pour changer de système (un serveur, un fichier...), il suffit d'écrire un autre stockage
 * avec les deux mêmes méthodes.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  C.Storage = {
    /* Conserve dans le navigateur (localStorage). Ne plante jamais : en cas d'échec, read() renvoie null. */
    local: function (key) {
      return {
        read: function () {
          try {
            var raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
          } catch (e) { return null; }
        },
        write: function (data) {
          try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { /* stockage indisponible : ignoré */ }
        }
      };
    },
    /* Conserve le temps de l'onglet ouvert (sessionStorage) : disparaît à la fermeture de l'onglet. Sert à la phrase secrète,
     * pour ne pas la retaper à chaque rechargement de la page. */
    session: function (key) {
      return {
        read: function () {
          try { var raw = sessionStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
        },
        write: function (data) {
          try { if (data === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, JSON.stringify(data)); } catch (e) { /* ignoré */ }
        }
      };
    },
    /* Conserve de GROS fichiers (photos de tickets) dans le navigateur, sur cet appareil (IndexedDB). Tout est asynchrone :
     * keys(), get(k), put(k, blob), remove(k) renvoient des promesses. Ne plante jamais : si IndexedDB est indisponible,
     * keys() donne [], get() donne null et put() échoue (promesse rejetée) pour que l'on puisse le dire. */
    blobs: function (name) {
      var dbp = null;
      function db() {
        if (!dbp) dbp = new Promise(function (resolve, reject) {
          try {
            var req = indexedDB.open(name, 1);
            req.onupgradeneeded = function () { req.result.createObjectStore('files'); };
            req.onsuccess = function () { resolve(req.result); };
            req.onerror = function () { reject(req.error); };
          } catch (e) { reject(e); }
        });
        return dbp;
      }
      function run(mode, fn, fallback) {
        return db().then(function (d) {
          return new Promise(function (resolve, reject) {
            var tx = d.transaction('files', mode), out;
            out = fn(tx.objectStore('files'));
            tx.oncomplete = function () { resolve(out && 'result' in out ? out.result : undefined); };
            tx.onerror = tx.onabort = function () { reject(tx.error); };
          });
        }, function (e) { if (fallback !== undefined) return fallback; throw e; });
      }
      return {
        keys: function () { return run('readonly', function (st) { return st.getAllKeys(); }, []).then(function (k) { return k || []; }); },
        get: function (k) { return run('readonly', function (st) { return st.get(k); }, null).then(function (v) { return v || null; }); },
        put: function (k, blob) { return run('readwrite', function (st) { st.put(blob, k); }); },
        remove: function (k) { return run('readwrite', function (st) { st.delete(k); }, undefined); }
      };
    },
    /* Même interface que blobs(), en mémoire : pour les tests. */
    blobsMemory: function () {
      var m = {};
      return {
        keys: function () { return Promise.resolve(Object.keys(m)); },
        get: function (k) { return Promise.resolve(k in m ? m[k] : null); },
        put: function (k, b) { m[k] = b; return Promise.resolve(); },
        remove: function (k) { delete m[k]; return Promise.resolve(); }
      };
    },
    /* Conserve en mémoire seulement : pratique pour les tests. */
    memory: function (initial) {
      var data = initial === undefined ? null : JSON.parse(JSON.stringify(initial));
      return {
        read: function () { return data === null ? null : JSON.parse(JSON.stringify(data)); },
        write: function (d) { data = JSON.parse(JSON.stringify(d)); }
      };
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
