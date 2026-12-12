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
