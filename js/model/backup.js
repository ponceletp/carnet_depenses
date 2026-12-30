/*
 * MODÈLE · backup.js  (sauvegarde COMPLÈTE : toutes les parties de l'application en un seul texte)
 *
 * Chaque partie (Mes comptes, Simulation immobilière, Placements simulés, Placements réels, Entre nous (onglet retiré : données seulement conservées), Opérations récurrentes) garde ses données
 * dans son propre « stockage ». Ce modèle les rassemble pour la sauvegarde et les remet en place pour la restauration.
 * Il travaille sur les stockages, pas sur les modèles : il ne connaît pas leurs règles. Au démarrage suivant, chaque
 * modèle relit et nettoie lui-même ses données (comme pour des données d'une ancienne version).
 *
 * Format du texte :
 *   { "app": "carnet-depenses", "version": 1, "savedAt": "AAAA-MM-JJ", "data": { ledger, simulation, portfolio, holdings, shared, recurring, budgets } }
 * `version` est le numéro du FORMAT de sauvegarde : s'il change un jour, importText saura convertir les anciennes.
 *
 * Restauration : tout est vérifié AVANT d'écrire quoi que ce soit ; si le texte est invalide, rien ne change.
 * Une partie absente de la sauvegarde est remise à zéro. Après une restauration, la page doit être rechargée pour
 * que chaque modèle relise ses données (c'est le travail de la vue).
 *
 * L'ancienne sauvegarde (celle de « Mes comptes » seulement, sans « app ») est reconnue par kind() : elle reste
 * restaurable par ledger.importJSON, qui ne touche pas aux autres parties.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var APP = 'carnet-depenses';
  var VERSION = 1;
  var PARTS = ['ledger', 'simulation', 'portfolio', 'holdings', 'shared', 'recurring', 'budgets', 'goals'];

  /* Ce que doit contenir chaque partie pour être acceptée (le contenu détaillé est nettoyé par le modèle au rechargement). */
  var CHECKS = {
    ledger: function (d) { return Array.isArray(d.items); },
    simulation: function (d) { return !d.inputs || typeof d.inputs === 'object'; },
    portfolio: function (d) { return Array.isArray(d.placements); },
    holdings: function (d) { return Array.isArray(d.holdings) && Array.isArray(d.entries); },
    shared: function (d) { return Array.isArray(d.people) && Array.isArray(d.entries); },
    recurring: function (d) { return Array.isArray(d.rules); },
    goals: function (d) { return Array.isArray(d.goals) && Array.isArray(d.moves); },
    budgets: function (d) { return !!d.limits && typeof d.limits === 'object' && !Array.isArray(d.limits); }
  };

  function isObject(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function isoOf(d) { return d.getFullYear() + '-' + C.Util.pad(d.getMonth() + 1) + '-' + C.Util.pad(d.getDate()); }

  /* stores : { ledger, simulation, portfolio, holdings, shared, recurring, budgets, goals } : des stockages (read / write). */
  function Backup(stores, now) {
    function exportText() {
      var data = {};
      PARTS.forEach(function (k) {
        var v = stores[k] ? stores[k].read() : null;
        if (v !== null && v !== undefined) data[k] = v;
      });
      return JSON.stringify({ app: APP, version: VERSION, savedAt: isoOf(now || new Date()), data: data }, null, 2);
    }

    /* 'full' : sauvegarde complète ; 'ledger' : ancienne sauvegarde de « Mes comptes » ; null : illisible. */
    function kind(text) {
      try {
        var d = JSON.parse(text);
        if (isObject(d) && d.app === APP) return 'full';
        if (isObject(d) && Array.isArray(d.items)) return 'ledger';
      } catch (e) { /* texte illisible */ }
      return null;
    }

    function importText(text) {
      var d;
      try { d = JSON.parse(text); } catch (e) { return { ok: false, error: 'unreadable' }; }
      if (!isObject(d) || d.app !== APP || !isObject(d.data)) return { ok: false, error: 'format' };
      if (!Number.isInteger(d.version) || d.version < 1) return { ok: false, error: 'format' };
      if (d.version > VERSION) return { ok: false, error: 'too-new' };      // faite par une version plus récente de l'application
      var bad = null;
      PARTS.forEach(function (k) {
        var v = d.data[k];
        if (v === undefined || v === null) return;
        if (!isObject(v) || !CHECKS[k](v)) bad = bad || k;
      });
      if (bad) return { ok: false, error: 'invalid-part', part: bad };
      var restored = [];
      PARTS.forEach(function (k) {
        var v = d.data[k];
        if (!stores[k]) return;
        stores[k].write(v === undefined ? null : v);
        if (v !== undefined && v !== null) restored.push(k);
      });
      return { ok: true, parts: restored };
    }

    return { exportText: exportText, importText: importText, kind: kind };
  }

  Backup.PARTS = PARTS;
  Backup.VERSION = VERSION;
  C.Backup = Backup;
})(typeof window !== 'undefined' ? window : globalThis);
